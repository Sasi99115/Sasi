import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import {
  API_SEAL_PLANS_MATRIX,
  INITIAL_MWP_VIDEOS,
  ROTARY_EQUIPMENT_TYPES,
} from '../src/data/mwpContent.ts';

dotenv.config();

const execFileAsync = promisify(execFile);

if (!process.env.GEMINI_API_KEY) {
  console.error('Missing GEMINI_API_KEY in environment.');
  process.exit(1);
}

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const TMP_DIR = path.resolve('scripts/.tmp_tts_wav');
const MANIFEST_PATH = path.resolve('scripts/generated_audio_manifest.json');
fs.mkdirSync(TMP_DIR, { recursive: true });

function formatVttTime(sec) {
  const clamped = Math.max(0, sec);
  const totalMs = Math.round(clamped * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function formatDurationLabel(sec) {
  const s = Math.max(1, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function cleanNarrationText(raw) {
  return raw
    .replace(/<=+/g, 'less than or equal to ')
    .replace(/>=+/g, 'greater than or equal to ')
    .replace(/±/g, 'plus or minus ')
    .replace(/µm/g, 'micron')
    .replace(/°C/g, ' degrees Celsius')
    .replace(/°/g, ' degrees')
    .replace(/MΩ/g, ' megaohms')
    .replace(/->/g, ' to ')
    .replace(/<->/g, ' circulating through ')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitIntoCueSentences(displayText) {
  const rawParts = displayText
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const out = [];
  for (const part of rawParts) {
    if (part.length <= 135) {
      out.push(part);
    } else {
      const sub = part.split(/(?<=[,;:])\s+/);
      let buf = '';
      for (const piece of sub) {
        if ((buf + ' ' + piece).trim().length > 125 && buf) {
          out.push(buf.trim());
          buf = piece;
        } else {
          buf = (buf + ' ' + piece).trim();
        }
      }
      if (buf) out.push(buf);
    }
  }
  return out.length > 0 ? out : [displayText.trim()];
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function synthesizeViaTts(text, baseOutPath) {
  const wavOutPath = `${baseOutPath}.wav`;
  const pcmOutPath = `${baseOutPath}.pcm`;

  const interactionModels = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
  for (const model of interactionModels) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const interaction = await audioAi.interactions.create({
          model,
          input: [
            {
              type: 'text',
              text,
              annotations: [
                {
                  type: 'speech_metadata',
                  style: 'Clear, authoritative technical engineering trainer',
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [
              {
                language: 'en-US',
                voice: 'Kore',
              },
            ],
          },
          store: false,
        });

        const data = interaction?.output_audio?.data;
        if (!data) {
          throw new Error(`TTS response missing output_audio.data from ${model}`);
        }
        const wavBuf = Buffer.from(data, 'base64');
        if (wavBuf.length < 16000) {
          throw new Error(`Synthesized WAV too short (${wavBuf.length} bytes)`);
        }
        fs.writeFileSync(wavOutPath, wavBuf);
        return { inputPath: wavOutPath, isRawPcm: false };
      } catch (err) {
        const msg = String(err);
        console.warn(`TTS (${model}) attempt ${attempt} failed for ${path.basename(baseOutPath)}: ${msg.slice(0, 140)}`);
        if (msg.includes('429') || msg.includes('quota')) {
          break; // switch to next model immediately on quota limit
        }
        await sleep(1200 * attempt);
      }
    }
  }

  // Fallback to gemini-2.5-flash-preview-tts via generateContent (returns 24kHz mono 16-bit PCM)
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const resp = await audioAi.models.generateContent({
        model: 'gemini-2.5-flash-preview-tts',
        contents: `Speak clearly as a mechanical refinery training engineer: ${text}`,
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });
      const data = resp?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!data) {
        throw new Error('2.5-flash-preview-tts missing inlineData');
      }
      const pcmBuf = Buffer.from(data, 'base64');
      if (pcmBuf.length < 16000) {
        throw new Error(`Synthesized PCM too short (${pcmBuf.length} bytes)`);
      }
      fs.writeFileSync(pcmOutPath, pcmBuf);
      return { inputPath: pcmOutPath, isRawPcm: true };
    } catch (err) {
      console.warn(`TTS (2.5-flash-preview-tts) attempt ${attempt} failed: ${String(err).slice(0, 140)}`);
      await sleep(1500 * attempt);
    }
  }

  throw new Error(`All Gemini TTS models failed for ${path.basename(baseOutPath)}`);
}

async function probeDuration(filePath) {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    filePath,
  ]);
  const val = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(val) || val <= 0) {
    throw new Error(`Invalid duration from ffprobe on ${filePath}: "${stdout}"`);
  }
  return val;
}

function buildJobs() {
  const jobs = [];

  for (const item of INITIAL_MWP_VIDEOS) {
    if (item.id === 'mwp-rot-01') continue; // Already has native AAC narration in MP4
    const safetyLine =
      item.safetyChecklist.length > 0
        ? `Key safety note: ${item.safetyChecklist[0]}`
        : '';
    jobs.push({
      group: 'mwp',
      id: item.id,
      introPrefix: `${item.mwpCode}, ${item.title}.`,
      outroLine: safetyLine,
      chapters: item.chapters,
    });
  }

  for (const eq of ROTARY_EQUIPMENT_TYPES) {
    jobs.push({
      group: 'demos',
      id: eq.id,
      introPrefix: `${eq.code}, ${eq.name}, standard ${eq.apiStandard}.`,
      outroLine: `Preventive maintenance cadence: ${eq.pmInterval}. Critical checks: ${eq.criticalChecks}.`,
      chapters: eq.demoChapters,
    });
  }

  for (const plan of API_SEAL_PLANS_MATRIX) {
    jobs.push({
      group: 'seals',
      id: plan.id,
      introPrefix: `API 682 ${plan.plan}, ${plan.name}.`,
      outroLine: `Application: ${plan.application}`,
      chapters: plan.chapters,
    });
  }

  return jobs;
}

function buildChapterTexts(job) {
  return job.chapters.map((ch, i) => {
    const cleanLabel = ch.label.replace(/^\d+\s*·\s*/, '').trim();
    const partsDisplay = [];
    if (i === 0) partsDisplay.push(job.introPrefix);
    partsDisplay.push(`${cleanLabel}. ${ch.instruction}`);
    if (ch.holdPoint) partsDisplay.push(ch.holdPoint);
    if (i === job.chapters.length - 1 && job.outroLine) partsDisplay.push(job.outroLine);
    const displayFull = partsDisplay.join(' ').replace(/\s+/g, ' ').trim();
    return {
      displayFull,
      spokenText: cleanNarrationText(displayFull),
      displaySentences: splitIntoCueSentences(displayFull),
    };
  });
}

async function processJob(job) {
  const audioRel = `/assets/audio/${job.group}/${job.id}.mp3`;
  const vttRel = `/assets/subtitles/${job.group}/${job.id}.vtt`;
  const mp3Path = path.resolve('public', audioRel.slice(1));
  const vttPath = path.resolve('public', vttRel.slice(1));
  fs.mkdirSync(path.dirname(mp3Path), { recursive: true });
  fs.mkdirSync(path.dirname(vttPath), { recursive: true });

  const chapterTexts = buildChapterTexts(job);
  const baseTmp = path.join(TMP_DIR, `${job.group}_${job.id}`);
  const combinedSpoken = chapterTexts.map((c) => c.spokenText).join(' ... ');

  const { inputPath, isRawPcm } = await synthesizeViaTts(combinedSpoken, baseTmp);

  const ffmpegArgs = isRawPcm
    ? ['-y', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', inputPath, '-vn', '-b:a', '48k', mp3Path]
    : ['-y', '-i', inputPath, '-vn', '-ac', '1', '-ar', '24000', '-b:a', '48k', mp3Path];

  await execFileAsync('ffmpeg', ffmpegArgs);

  const totalDuration = await probeDuration(mp3Path);
  const totalChars = chapterTexts.reduce(
    (sum, c) => sum + Math.max(c.spokenText.length, 10),
    0,
  );
  const chapterDurations = [];
  let allocated = 0;
  for (let i = 0; i < chapterTexts.length; i += 1) {
    const dur =
      i === chapterTexts.length - 1
        ? Math.max(0.5, totalDuration - allocated)
        : totalDuration * (Math.max(chapterTexts[i].spokenText.length, 10) / totalChars);
    chapterDurations.push(dur);
    allocated += dur;
  }

  const chapterTimeSecs = [];
  const transcript = [];
  let cursor = 0;

  for (let i = 0; i < chapterTexts.length; i += 1) {
    const chDuration = chapterDurations[i];
    const sentences = chapterTexts[i].displaySentences;
    chapterTimeSecs.push(Math.round(cursor));
    const sentChars = sentences.reduce((sum, s) => sum + Math.max(s.length, 8), 0);
    let localCursor = cursor;

    for (let j = 0; j < sentences.length; j += 1) {
      const s = sentences[j];
      const weight = Math.max(s.length, 8) / sentChars;
      const sliceDur =
        j === sentences.length - 1
          ? cursor + chDuration - localCursor
          : chDuration * weight;
      const startSec = Number(localCursor.toFixed(2));
      const endSec = Number((localCursor + sliceDur).toFixed(2));
      transcript.push({ startSec, endSec, text: s });
      localCursor += sliceDur;
    }
    cursor += chDuration;
  }

  if (transcript.length > 0) {
    transcript[transcript.length - 1].endSec = Number(totalDuration.toFixed(2));
  }

  const vttLines = ['WEBVTT', ''];
  for (const cue of transcript) {
    vttLines.push(`${formatVttTime(cue.startSec)} --> ${formatVttTime(cue.endSec)}`);
    vttLines.push(cue.text);
    vttLines.push('');
  }
  fs.writeFileSync(vttPath, vttLines.join('\n'), 'utf8');

  const roundedSec = Math.max(1, Math.round(totalDuration));
  return {
    id: job.id,
    group: job.group,
    audioUrl: audioRel,
    subtitlesUrl: vttRel,
    durationSec: roundedSec,
    durationLabel: formatDurationLabel(roundedSec),
    chapterTimeSecs,
    transcript,
  };
}

async function main() {
  const jobs = buildJobs();
  console.log(`Preparing synchronized technical voice-overs for ${jobs.length} modules...`);

  const existing = fs.existsSync(MANIFEST_PATH)
    ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
    : {};

  let idx = 0;
  const concurrency = 6;

  async function worker() {
    while (idx < jobs.length) {
      const myIdx = idx;
      idx += 1;
      const job = jobs[myIdx];
      const expectedMp3 = path.resolve('public', `assets/audio/${job.group}/${job.id}.mp3`);
      const expectedVtt = path.resolve('public', `assets/subtitles/${job.group}/${job.id}.vtt`);
      if (existing[job.id] && fs.existsSync(expectedMp3) && fs.existsSync(expectedVtt)) {
        console.log(`[${myIdx + 1}/${jobs.length}] Skipping already generated ${job.group}/${job.id}`);
        continue;
      }

      const result = await processJob(job);
      existing[job.id] = result;
      fs.writeFileSync(MANIFEST_PATH, JSON.stringify(existing, null, 2), 'utf8');
      console.log(
        `[${myIdx + 1}/${jobs.length}] ${job.group}/${job.id} -> ${result.durationLabel} (${result.transcript.length} cues)`,
      );
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  console.log(`All audio & WebVTT files written cleanly. Manifest saved to ${MANIFEST_PATH}`);
}

main().catch((err) => {
  console.error('Audio generation failed:', err);
  process.exit(1);
});

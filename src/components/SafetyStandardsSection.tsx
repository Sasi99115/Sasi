import { Card3D } from './Card3D';
import { Rotary3DCanvas } from './Rotary3DCanvas';

export interface SafetyPillar {
  index: string;
  title: string;
  description: string;
}

interface SafetyStandardsSectionProps {
  pillars: SafetyPillar[];
}

export function SafetyStandardsSection({ pillars }: SafetyStandardsSectionProps) {
  return (
    <section
      id="safety-standards"
      className="bg-[#E8EEF5] border-b border-[#CBD5E1]"
    >
      <div className="mx-auto max-w-[1360px] px-5 sm:px-8 py-12 lg:py-14 space-y-8">
        <div className="portal-card p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-3">
            <p className="text-xs font-mono font-bold uppercase tracking-wider text-[#D9232E]">
              Field Execution Discipline
            </p>
            <h2
              className="text-2xl sm:text-3xl font-extrabold text-[#003B73] tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Mandatory Standards &amp; 3D Rotary Anatomy
            </h2>
            <p className="text-sm sm:text-base text-[#334155] leading-relaxed">
              Inspect the centrifugal pump volute, mechanical seal cartridge, spacer coupling, and motor shaft in live 3D before executing field isolation and torque checks.
            </p>
          </div>

          <div className="lg:col-span-7 aspect-video rounded-md overflow-hidden border-2 border-[#003B73] shadow-lg bg-[#001833]">
            <Rotary3DCanvas equipmentCode="HPCL API-610 PUMP SKID" compact />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {pillars.map((pillar, idx) => (
            <Card3D key={pillar.index} intensity={7} delay={idx * 0.08}>
              <div className="h-full portal-card border-t-4 border-t-[#003B73] p-5 space-y-2 hover:shadow-md transition-shadow">
                <p className="font-mono text-sm font-bold text-[#D9232E] tabular-nums">
                  {pillar.index}
                </p>
                <h3 className="text-lg font-bold text-[#0F172A]">
                  {pillar.title}
                </h3>
                <p className="text-sm leading-relaxed text-[#475569]">
                  {pillar.description}
                </p>
              </div>
            </Card3D>
          ))}
        </div>
      </div>
    </section>
  );
}

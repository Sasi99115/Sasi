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
      className="bg-white border-b border-[#C7D8EB]"
    >
      <div className="mx-auto max-w-[1360px] px-5 sm:px-8 py-14 lg:py-16 space-y-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-3">
            <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#D51920]">
              Field Execution Discipline
            </p>
            <h2
              className="font-heading text-2xl sm:text-3xl font-bold text-[#002247] tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Mandatory Standards & 3D Rotary Anatomy
            </h2>
            <p className="text-sm sm:text-base text-[#244369] leading-relaxed">
              Inspect the centrifugal pump volute, mechanical seal cartridge, spacer coupling, and motor shaft in live 3D before executing field isolation and torque checks.
            </p>
          </div>

          <div className="lg:col-span-7 aspect-video rounded-lg overflow-hidden border-2 border-[#003B73] shadow-xl">
            <Rotary3DCanvas equipmentCode="HPCL API-610 PUMP SKID" compact />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-8 border-t border-[#C7D8EB]">
          {pillars.map((pillar, idx) => (
            <Card3D key={pillar.index} intensity={7} delay={idx * 0.08}>
              <div className="h-full p-6 bg-[#F4F8FC] border border-[#C7D8EB] rounded-lg space-y-2.5 shadow-sm hover:shadow-md transition-shadow">
                <p className="font-mono text-sm font-bold text-[#D51920] tabular-nums">
                  {pillar.index}
                </p>
                <h3 className="font-heading text-lg font-semibold text-[#002247]">
                  {pillar.title}
                </h3>
                <p className="text-sm leading-relaxed text-[#244369]">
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

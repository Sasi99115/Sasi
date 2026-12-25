interface HpclLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

const HPCL_SYMBOL_SRC = '/assets/aistudio/image_f59f1e76.png';

export function HpclLogo({ size = 'sm' }: HpclLogoProps) {
  const height =
    size === 'lg' ? 68 : size === 'md' ? 48 : size === 'sm' ? 40 : 22;
  const width = Math.round((height * 500) / 636);

  return (
    <img
      src={HPCL_SYMBOL_SRC}
      alt="HPCL Official Symbol"
      width={width}
      height={height}
      style={{ width, height }}
      className="shrink-0 object-contain rounded-[1px] bg-white shadow-xs select-none"
      draggable={false}
    />
  );
}

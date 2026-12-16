import Image from 'next/image';
import ElectricBorder from './ElectricBorder';

export default function LoadingScreen() {
  return (
    <div
      role="status"
      className="fixed inset-0 z-[100] grid place-items-center overflow-hidden bg-[#060912]"
    >
      <ElectricBorder
        className="w-[clamp(72px,18vmin,140px)]"
        glowColor="#7df9ff"
        spread={0.15}
        chaos={0.3}
        thickness={0.85}
        arcs={0}
        interactive={false}
        intro={false}
      >
        <Image
          src="/images/logo.webp"
          alt="University logo"
          width={235}
          height={302}
          priority
          unoptimized
          className="pointer-events-none block h-auto w-full drop-shadow-[0_0_28px_rgba(255,255,255,0.24)]"
        />
      </ElectricBorder>
      <span className="sr-only">Loading…</span>
    </div>
  );
}

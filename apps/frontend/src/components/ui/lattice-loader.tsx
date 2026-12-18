import Image from 'next/image';
import './LatticeLoader.css';

export default function LatticeLoader() {
  return (
    <span className="lattice-loader" role="status" aria-label="Loading">
      <Image src="/images/logo.webp" width={21} height={27} alt="" />
    </span>
  );
}

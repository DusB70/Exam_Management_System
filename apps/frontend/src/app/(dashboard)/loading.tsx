import LatticeLoader from '@/components/ui/lattice-loader';

export default function Loading() {
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <LatticeLoader />
    </div>
  );
}

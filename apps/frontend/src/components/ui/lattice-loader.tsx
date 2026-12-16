import './LatticeLoader.css';

const orbit = [0, 1, 2, 7, null, 3, 6, 5, 4];

export default function LatticeLoader() {
  return (
    <span className="lattice-loader text-primary" role="status" aria-label="Loading">
      {orbit.map((step, index) => (
        <span
          key={index}
          aria-hidden="true"
          style={
            step === null
              ? { animation: 'none', opacity: 0.07 }
              : { animationDelay: `${step * 108 - 1728}ms` }
          }
        />
      ))}
    </span>
  );
}

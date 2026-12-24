// Ícones de comida que o @solar-icons não tem, desenhados no mesmo estilo
// cheio (grade 24x24) e com as mesmas props (size, color).
const icon = (children) =>
  function FoodIcon({ size = 24, color = 'currentColor' }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true" style={{ flex: 'none' }}>
        {children}
      </svg>
    );
  };

export const BurgerIcon = icon(
  <>
    <path d="M12 3C6.9 3 3 5.9 3 9.4c0 .6.5 1.1 1.1 1.1h15.8c.6 0 1.1-.5 1.1-1.1C21 5.9 17.1 3 12 3Z" />
    <rect x="2" y="12" width="20" height="3.4" rx="1.7" />
    <path d="M3.5 17h17c.3 0 .5.2.5.5 0 1.9-1.6 3.5-3.5 3.5h-11C4.6 21 3 19.4 3 17.5c0-.3.2-.5.5-.5Z" />
  </>
);

export const FriesIcon = icon(
  <>
    <rect x="6" y="4" width="2.6" height="8" rx="1" />
    <rect x="9.4" y="2" width="2.6" height="10" rx="1" />
    <rect x="12.8" y="3" width="2.6" height="9" rx="1" />
    <rect x="16" y="5" width="2.4" height="7" rx="1" />
    <path d="M4.2 9.5c2 1.700 4.700 2.600 7.800 2.600s5.800-.9 7.800-2.600l-1.700 10.800c-.1.9-.9 1.700-1.900 1.700H7.800c-1 0-1.800-.7-1.900-1.700L4.2 9.5Z" />
  </>
);

export const SodaIcon = icon(
  <>
    <path d="M13.200 1.800 17.500 1a1 1 0 0 1 .4 2l-3.200.6-.6 3.4h-2l.8-4.400c.050-.400.350-.720.750-.8Z" />
    <rect x="4" y="7" width="16" height="3" rx="1.2" />
    <path d="M5.3 11h13.4l-1.200 9.600c-.150 1.350-1.150 2.400-2.500 2.400H9c-1.350 0-2.350-1.050-2.500-2.400L5.3 11Z" />
  </>
);

export const PizzaIcon = icon(
  <path
    fillRule="evenodd"
    d="M2.500 6.200C5.200 4 8.500 2.800 12 2.800s6.800 1.200 9.500 3.400c.400.350.500.9.250 1.350l-8.900 15c-.400.650-1.300.650-1.700 0l-8.900-15c-.250-.450-.150-1 .250-1.350ZM9 7.500a1.800 1.800 0 1 0 0 3.6 1.800 1.800 0 0 0 0-3.6Zm6 1.200a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2Zm-3.200 5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z"
  />
);

export const IceCreamIcon = icon(
  <>
    <path d="M12 1.500a6 6 0 0 0-5.900 4.900A3.300 3.300 0 0 0 7.300 12.800h9.400a3.300 3.300 0 0 0 1.200-6.400A6 6 0 0 0 12 1.500Z" />
    <path d="M7.500 14.300h9l-3.600 8c-.350.750-1.450.750-1.800 0l-3.600-8Z" />
  </>
);

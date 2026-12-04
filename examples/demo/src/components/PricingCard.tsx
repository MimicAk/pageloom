export interface PricingCardProps {
  plan: string;
  price: string;
  period: 'month' | 'year';
  features: Array<{ text: string }>;
  highlighted?: boolean;
  accent?: string;
}

/** An ordinary app component. It knows nothing about the page builder. */
export function PricingCard({ plan, price, period, features, highlighted, accent = '#0f766e' }: PricingCardProps) {
  return (
    <article
      className="pricing-card"
      style={highlighted ? { borderColor: accent, boxShadow: `0 12px 32px -18px ${accent}` } : undefined}
    >
      <h3 className="pricing-card__plan">{plan}</h3>
      <p className="pricing-card__price">
        <strong style={highlighted ? { color: accent } : undefined}>{price}</strong>
        <span> / {period}</span>
      </p>
      <ul className="pricing-card__features">
        {(features ?? []).map((feature, index) => (
          <li key={index}>{feature.text}</li>
        ))}
      </ul>
    </article>
  );
}

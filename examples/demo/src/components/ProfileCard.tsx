export interface ProfileCardProps {
  name: string;
  role: string;
  /** A plain image address: this component knows nothing about media values. */
  avatarUrl: string;
  avatarAlt: string;
  href?: string;
  target?: string;
  rel?: string;
}

/** An app component with its own prop names. The binding's `mapProps` translates the stored values into them. */
export function ProfileCard({ name, role, avatarUrl, avatarAlt, href, target, rel }: ProfileCardProps) {
  const body = (
    <>
      {avatarUrl ? (
        <img className="profile-card__avatar" src={avatarUrl} alt={avatarAlt} width={56} height={56} loading="lazy" />
      ) : (
        <span className="profile-card__avatar profile-card__avatar--empty" aria-hidden="true">
          {name.slice(0, 1)}
        </span>
      )}
      <span className="profile-card__text">
        <strong>{name}</strong>
        <span>{role}</span>
      </span>
    </>
  );
  return href ? (
    <a className="profile-card" href={href} target={target} rel={rel}>
      {body}
    </a>
  ) : (
    <div className="profile-card">{body}</div>
  );
}

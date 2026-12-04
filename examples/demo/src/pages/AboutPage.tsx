import { Editable, EditableImage, EditablePage, EditableText, Region } from '@mimicak/pageloom-react';

function TeamCard({ name, role, bio }: { name: string; role: string; bio: string }) {
  return (
    <div className="team-card">
      <div className="team-card__avatar" aria-hidden="true">
        {name.slice(0, 1)}
      </div>
      <div>
        <strong>{name}</strong>
        <div className="team-card__role">{role}</div>
        <p>{bio}</p>
      </div>
    </div>
  );
}

/**
 * A page written by a developer. The layout stays in code; the parts wrapped in
 * Editable* can be changed in the editor, and the Regions accept builder content.
 */
export function AboutPage() {
  return (
    <EditablePage pageKey="about">
      <main className="about">
        <header className="about__hero">
          <div>
            <EditableText id="hero-title" as="h1">
              We build furniture that lasts
            </EditableText>
            <EditableText id="hero-lead" as="p" multiline>
              Three generations of joiners, one workshop, and a stubborn belief that a table should outlive its owner.
            </EditableText>
          </div>
          <EditableImage
            id="hero-image"
            src="/table.svg"
            alt="Illustration of a table"
            width={600}
            height={400}
          />
        </header>

        <Region id="after-hero" title="Below the hero" />

        <section className="about__team">
          <h2>The people</h2>
          <Editable
            id="team-lead"
            as={TeamCard}
            title="Team card"
            controls={{
              name: { type: 'text', label: 'Name' },
              role: { type: 'text', label: 'Role' },
              bio: { type: 'textarea', label: 'Bio' },
            }}
            name="Maria Jensen"
            role="Founder and master joiner"
            bio="Maria started in her grandfather's workshop at fourteen and never left."
          />
        </section>

        <Region id="before-footer" title="Above the footer" />

        <footer className="about__footer">Hand-written footer, not editable.</footer>
      </main>
    </EditablePage>
  );
}

export default function TalkTrack({ talk, scenarios = [] }) {
  return <>
    <ol className="talk" data-testid="talk-track">
      {talk.map((t) => <li key={t.id}><h2>{t.title}</h2><p>{t.say}</p></li>)}
    </ol>
    {scenarios.length > 0 && <section aria-labelledby="talk-scenarios-title">
      <h2 id="talk-scenarios-title">The scenarios</h2>
      <ol className="talk" data-testid="talk-scenarios">
        {scenarios.map((scenario) => <li key={scenario.id} data-testid={`talk-scenario-${scenario.id}`}><h3>{scenario.title}</h3><p>{scenario.lesson}</p></li>)}
      </ol>
    </section>}
  </>;
}

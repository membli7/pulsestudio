import Icon from './Icon.jsx';

export default function MetricCard({ label, value, detail, icon, accent = false }) {
  return (
    <article className={`metric-card${accent ? ' metric-card--accent' : ''}`}>
      <div className="metric-card__top">
        <span className="metric-card__label">{label}</span>
        <span className="metric-card__icon"><Icon name={icon} size={19} /></span>
      </div>
      <p className="metric-card__value">{value}</p>
      <p className="metric-card__detail">{detail}</p>
    </article>
  );
}

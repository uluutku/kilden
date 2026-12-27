import { useEffect, useState } from 'react';
import type { Health, HealthItem, HealthState } from '../../../../shared/types.ts';
import { MetalRing } from '../../components/MetalRing.tsx';
import { api } from '../../lib/api.ts';
import { locale, t, translateServerText } from '../../lib/i18n.ts';
import { attempt } from '../../lib/store.ts';

const REFRESH_MS = 2500;

const STATE_LABELS: Record<HealthState, string> = {
  ok: 'Ready',
  missing: 'Missing',
  optional: 'Optional',
  warning: 'Warning',
};

/** What is installed and what is missing, with a button to install the rest. */
export function SetupStatus() {
  const [health, setHealth] = useState<Health>();
  const isInstalling = health?.setup.running ?? false;
  const refresh = () =>
    api<Health>('health')
      .then(setHealth)
      .catch(() => {});

  // Refresh only calls a state setter.
  useEffect(() => {
    if (!isInstalling) {
      void refresh();
      return;
    }
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [isInstalling]);

  const install = async (trellis: boolean) => {
    await attempt(api('setup', { trellis }), t('Download started'));
    await refresh();
  };

  if (!health) {
    return (
      <section className="setup-status">
        <div>
          <h2>{t('Setup status')}</h2>
          <p>{t('Checking the components')}</p>
        </div>
      </section>
    );
  }
  const hasOptional = health.items.some(item => item.state === 'optional');
  return (
    <section className="setup-status">
      <div>
        <h2>{t('Setup status')}</h2>
        <p>{summarize(health)}</p>
        {!isInstalling && (
          <div className="setup-buttons">
            {health.missing > 0 && (
              <MetalRing>
                <button type="button" className="button primary" onClick={() => install(false)}>
                  {t('Install missing')}
                </button>
              </MetalRing>
            )}
            {hasOptional && !health.missing && (
              <button type="button" className="button" onClick={() => install(true)}>
                {t('Download optional')}
              </button>
            )}
            <button type="button" className="button" onClick={refresh}>
              {t('Check again')}
            </button>
          </div>
        )}
        {(isInstalling || health.setup.code !== null) && (
          <pre role="log">
            {health.setup.lines.map(translateServerText).join('\n') || t('Starting')}
          </pre>
        )}
      </div>
      <div>
        {[...Map.groupBy(health.items, item => item.group)].map(([group, items]) => (
          <div className="component-group" key={group}>
            <h3>{translateServerText(group)}</h3>
            <ul>
              {items.map(item => (
                <Component key={`${item.name} ${item.note}`} item={item} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

const Component = ({ item }: { item: HealthItem }) => (
  <li className={`is-${item.state}`}>
    <i aria-hidden="true" />
    <div>
      <b>{translateServerText(item.name)}</b>
      <span>{translateServerText(item.note)}</span>
    </div>
    {item.gb && <small>{formatGigabytes(item.gb)} GB</small>}
    <em>{t(STATE_LABELS[item.state])}</em>
  </li>
);

function summarize({ missing, items }: Health): string {
  if (!missing) return t('Everything needed to create assets is ready.');
  const count =
    missing === 1
      ? t('{n} component missing', { n: 1 })
      : t('{n} components missing', { n: missing });
  const size = items
    .filter(item => item.state === 'missing')
    .reduce((sum, item) => sum + (item.gb ?? 0), 0);
  const download = size ? t(', {gb} GB to download', { gb: formatGigabytes(size, 1) }) : '';
  return `${count}${download}. ${t('An interrupted download resumes where it stopped.')}`;
}

const formatGigabytes = (size: number, minimumFractionDigits = 0): string =>
  size.toLocaleString(locale(), { minimumFractionDigits, maximumFractionDigits: 1 });

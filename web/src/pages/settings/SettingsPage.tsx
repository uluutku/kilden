import { type FormEvent, useEffect, useState } from 'react';
import type { Settings, SettingsPatch, StudioStatus } from '../../../../shared/types.ts';
import { CloseIcon } from '../../components/icons.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { api } from '../../lib/api.ts';
import { setLanguage, t, useLanguage } from '../../lib/i18n.ts';
import { isMotionReduced, setMotionReduced } from '../../lib/motion.ts';
import { attempt, showToast } from '../../lib/store.ts';
import { Section } from './Section.tsx';
import { SetupStatus } from './SetupStatus.tsx';

interface SectionProps {
  settings: Settings;
  /** Resolves to false when the studio refused the change. */
  save: (changes: SettingsPatch, message?: string) => Promise<boolean>;
}

export function SettingsPage() {
  const [settings, setSettings] = useState<Settings>();
  const [status, setStatus] = useState<StudioStatus>();
  useEffect(() => {
    api<Settings>('settings')
      .then(setSettings)
      .catch(() => {});
    api<StudioStatus>('status')
      .then(setStatus)
      .catch(() => {});
  }, []);
  if (!settings) return null;

  const save: SectionProps['save'] = async (changes, message = t('Saved')) => {
    const saved = await attempt(api<Settings & { restart: boolean }>('settings', changes));
    if (!saved) return false;
    setSettings(saved);
    showToast(saved.restart ? t('Saved. It takes effect after you restart the studio.') : message);
    return true;
  };

  return (
    <div className="settings">
      <h1>{t('Settings')}</h1>
      <LanguageSection />
      <PromptWriterSection settings={settings} save={save} />
      <SetupStatus />
      <QualitySection settings={settings} save={save} />
      <MotionSection />
      <RepairSection settings={settings} save={save} />
      <ProjectsSection settings={settings} save={save} />
      <DevicesSection settings={settings} save={save} addresses={status?.lanUrls} />
      <EngineSection status={status} dataDir={settings.dataDir} />
    </div>
  );
}

function LanguageSection() {
  const language = useLanguage();
  return (
    <Section
      title={t('Language')}
      description={t(
        'The language of this page. The prompt writer names new assets in the language you write in.',
      )}
    >
      <Segmented
        label={t('Language')}
        value={language}
        options={[
          ['en', 'English'],
          ['tr', 'Türkçe'],
        ]}
        onChange={setLanguage}
      />
    </Section>
  );
}

function PromptWriterSection({ settings: { writer }, save }: SectionProps) {
  const [isTesting, setTesting] = useState(false);
  const test = async () => {
    setTesting(true);
    const sample = await attempt(
      api<{ title: string }>('settings/writer-test', { use: writer.use }),
    );
    setTesting(false);
    if (sample) showToast(t('It works. Sample name: {title}', { title: sample.title }));
  };
  const saveLocal = (field: 'url' | 'model', value: string) => {
    if (value !== writer.local[field]) void save({ writer: { local: { [field]: value } } });
  };
  return (
    <Section
      title={t('Prompt writer')}
      description={t(
        'The model that turns your short request into a detailed description. Claude runs on the Claude Code subscription on this PC and needs no API key.',
      )}
    >
      <Segmented
        label={t('Prompt writer')}
        value={writer.use}
        options={[
          ['claude', 'Claude'],
          ['local', t('Local model')],
        ]}
        onChange={use => save({ writer: { use } })}
      />
      {writer.use === 'claude' ? (
        <Segmented
          label={t('Model')}
          value={writer.claude.model}
          options={[
            ['haiku', 'Haiku'],
            ['sonnet', 'Sonnet'],
            ['opus', 'Opus'],
          ]}
          onChange={model => save({ writer: { claude: { model } } })}
        />
      ) : (
        <>
          <label>
            {t('Address')}
            <input
              defaultValue={writer.local.url}
              onBlur={event => saveLocal('url', event.target.value)}
            />
          </label>
          <label>
            {t('Model')}
            <input
              defaultValue={writer.local.model}
              onBlur={event => saveLocal('model', event.target.value)}
            />
          </label>
        </>
      )}
      <button type="button" className="button" disabled={isTesting} onClick={test}>
        {isTesting ? t('Testing') : t('Test')}
      </button>
    </Section>
  );
}

function QualitySection({ settings: { quality }, save }: SectionProps) {
  return (
    <Section
      title={t('3D quality')}
      description={t(
        'Detail 1024 fits on a 12 GB card. 1536 needs more than 16 GB and is untested.',
      )}
    >
      <h3>{t('Detail')}</h3>
      <Segmented
        label={t('Detail')}
        value={quality.detail}
        options={[512, 1024, 1536].map(size => [size, size] as const)}
        onChange={detail => save({ quality: { detail } })}
      />
      <h3>{t('Texture')}</h3>
      <Segmented
        label={t('Texture')}
        value={quality.texture}
        options={[1024, 2048, 4096].map(size => [size, size] as const)}
        onChange={texture => save({ quality: { texture } })}
      />
      <h3>{t('Model')}</h3>
      <Segmented
        label={t('Model')}
        value={quality.engine}
        options={[
          ['pixal3d', 'Pixal3D'],
          ['trellis2', 'TRELLIS.2'],
        ]}
        onChange={engine => save({ quality: { engine } })}
      />
    </Section>
  );
}

const MotionSection = () => (
  <Section
    title={t('Animations')}
    description={t(
      'The waiting screen stays animated even if animations are off in Windows. Reduce them if you prefer.',
    )}
  >
    <Segmented
      label={t('Animations')}
      value={isMotionReduced()}
      options={[
        [false, t('On')],
        [true, t('Reduced')],
      ]}
      onChange={setMotionReduced}
    />
  </Section>
);

const RepairSection = ({ settings: { quality }, save }: SectionProps) => (
  <Section
    title={t('Automatic repair')}
    description={t(
      'Claude compares every 3D model with its design, and regenerates broken ones or remodels them with code. This increases your Claude usage.',
    )}
  >
    <Segmented
      label={t('Automatic repair')}
      value={quality.check !== false}
      options={[
        [true, t('On')],
        [false, t('Off')],
      ]}
      onChange={check => save({ quality: { check } })}
    />
  </Section>
);

function ProjectsSection({ settings: { projects }, save }: SectionProps) {
  const [draft, setDraft] = useState('');
  const add = async (event: FormEvent) => {
    event.preventDefault();
    const folder = draft.trim();
    if (!folder) return;
    const isSaved = await save(
      { projects: [...new Set([...projects, folder])] },
      t('Folder added'),
    );
    if (isSaved) setDraft('');
  };
  return (
    <Section
      title={t('Project folders')}
      description={t(
        'Folders you add appear as "Copy to" buttons on the asset page. For Unity, give a folder under Assets.',
      )}
    >
      {projects.map(folder => (
        <div className="project-folder" key={folder}>
          <span>{folder}</span>
          <button
            type="button"
            className="icon-button"
            aria-label={t('Remove folder {dir}', { dir: folder })}
            onClick={() => save({ projects: projects.filter(other => other !== folder) })}
          >
            <CloseIcon size={15} />
          </button>
        </div>
      ))}
      <form onSubmit={add}>
        <input
          aria-label={t('Folder path')}
          placeholder={t('C:\\MyGame\\Assets\\Kilden')}
          value={draft}
          onChange={event => setDraft(event.target.value)}
        />
        <button type="submit" className="button">
          {t('Add')}
        </button>
      </form>
    </Section>
  );
}

const DevicesSection = ({
  settings: { lan },
  save,
  addresses = [],
}: SectionProps & { addresses?: string[] }) => (
  <Section
    title={t('Other devices')}
    description={t(
      'If you turn this on, phones and computers on the same network can connect with the private address below. Only share it with people you trust.',
    )}
  >
    <Segmented
      label={t('Other devices')}
      value={lan}
      options={[
        [false, t('This PC only')],
        [true, t('Home network')],
      ]}
      onChange={isOpen => save({ lan: isOpen })}
    />
    {lan && addresses.map(address => <code key={address}>{address}</code>)}
  </Section>
);

function EngineSection({ status, dataDir }: { status?: StudioStatus; dataDir: string }) {
  const describe = () => {
    if (status?.engine.running) {
      // ComfyUI writes "cuda:0 NVIDIA GeForce RTX 4070 : native".
      const gpu = status.engine.gpu?.replace(/^\w+:\d+ | : \w+$/g, '') ?? '';
      return t('Running, {gpu}', { gpu });
    }
    return status?.engine.configured
      ? t('Off, starts with the first job')
      : t('Not installed. Run "npm run setup" in a terminal.');
  };
  return (
    <Section
      title={t('Generation engine')}
      description={t('When idle it shuts itself down and frees the memory.')}
    >
      {status && (
        <>
          <p>{describe()}</p>
          <p>{status.blender ? t('Blender ready') : t('Blender not found')}</p>
        </>
      )}
      <p>
        {t('Library')}: {dataDir}
      </p>
    </Section>
  );
}

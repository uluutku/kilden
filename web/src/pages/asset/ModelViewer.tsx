import { useEffect, useRef, useState } from 'react';
import { ThinkingOrb } from 'thinking-orbs';
import { t } from '../../lib/i18n.ts';
import { clipLabel, sortClips } from './clips.ts';
import { ModelScene } from './model-scene.ts';

/** Loaded on demand, because three.js is larger than the rest of the page. */
export default function ModelViewer({ url, clips = [] }: { url: string; clips?: string[] }) {
  const container = useRef<HTMLDivElement>(null);
  const scene = useRef<ModelScene>(null);
  const [isLoading, setLoading] = useState(true);
  const [problem, setProblem] = useState('');
  const [isClay, setClay] = useState(false);
  const [isWireframe, setWireframe] = useState(false);
  const sortedClips = sortClips(clips);
  const [clip, setClip] = useState(sortedClips[0]);

  useEffect(() => {
    if (!container.current) return;
    let created: ModelScene;
    try {
      created = new ModelScene(container.current);
    } catch {
      setProblem(t('This browser cannot show 3D. Turn on hardware acceleration.'));
      setLoading(false);
      return;
    }
    scene.current = created;
    created
      .load(url)
      .then(isShown => isShown && setLoading(false))
      .catch(() => {
        setProblem(t('Could not open the model. Try preparing the file again.'));
        setLoading(false);
      });
    return () => created.destroy();
  }, [url]);

  useEffect(() => {
    if (!isLoading) scene.current?.setLook({ isClay, isWireframe });
  }, [isLoading, isClay, isWireframe]);

  useEffect(() => {
    if (!isLoading && clip) scene.current?.play(clip);
  }, [isLoading, clip]);

  return (
    <div className="viewer" ref={container}>
      {isLoading && (
        <div className="viewer-message">
          <ThinkingOrb size={64} theme="dark" state="shaping" />
        </div>
      )}
      {problem && (
        <div className="viewer-message">
          <p>{problem}</p>
        </div>
      )}
      <div className="viewer-controls">
        {sortedClips.length > 0 && (
          <div role="radiogroup" aria-label={t('Animation')}>
            {sortedClips.map(name => (
              <button
                type="button"
                key={name}
                role="radio"
                aria-checked={clip === name}
                onClick={() => setClip(name)}
              >
                {t(clipLabel(name))}
              </button>
            ))}
          </div>
        )}
        <div>
          <button type="button" aria-pressed={isClay} onClick={() => setClay(!isClay)}>
            {t('Unpainted')}
          </button>
          <button
            type="button"
            aria-pressed={isWireframe}
            onClick={() => setWireframe(!isWireframe)}
          >
            {t('Wireframe')}
          </button>
        </div>
      </div>
    </div>
  );
}

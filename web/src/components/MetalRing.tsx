import { MetalFx } from 'metal-fx';
import { Component, type ReactElement, type ReactNode } from 'react';
import { useStore } from '../lib/store.ts';

interface Props {
  children: ReactElement;
  shape?: 'pill' | 'circle' | 'wide';
  isDimmed?: boolean;
}

/** The shining ring around the main button. A CSS ring lies underneath for browsers without WebGL. */
export function MetalRing({ children, shape = 'pill', isDimmed }: Props) {
  // The effect rests while the graphics card is needed for a job.
  const isBusy = useStore(state => state.jobs.some(job => job.status === 'running'));
  return (
    <span className={`metal-ring ${shape}${isDimmed ? ' dimmed' : ''}`}>
      <EffectBoundary fallback={children}>
        <MetalFx
          variant={shape === 'circle' ? 'circle' : 'button'}
          preset="chromatic"
          theme="dark"
          innerShadow
          strength={isDimmed ? 0.3 : 1}
          paused={isDimmed || isBusy}
          style={shape === 'wide' ? { width: '100%' } : undefined}
        >
          {children}
        </MetalFx>
      </EffectBoundary>
    </span>
  );
}

/** Keeps the button when the effect fails. */
class EffectBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasFailed: boolean }
> {
  override state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  override render() {
    return this.state.hasFailed ? this.props.fallback : this.props.children;
  }
}

import type { KindId, OptionGroup, Picks } from '../../../shared/types.ts';
import { translateServerText } from '../lib/i18n.ts';
import { useStore } from '../lib/store.ts';
import { Sample } from './Sample.tsx';

const PIXELS_PER_RATIO_UNIT = 26;

/** The height that follows from choices such as storeys or age. */
export const useSuggestedHeight = (kind: string, picks: Picks): number | undefined =>
  useStore(
    state =>
      state.options[kind as KindId]
        ?.flatMap(group => group.items.filter(item => picks[group.id] === item.id && item.height))
        .at(-1)?.height,
  );

interface Props {
  kind: string;
  value: Picks;
  onChange: (picks: Picks) => void;
}

/** Options of a kind. Pressing again clears a choice; the prompt writer decides what is left open. */
export function OptionPicker({ kind, value, onChange }: Props) {
  const groups = useStore(state => state.options[kind as KindId]);
  return groups?.map(group => (
    <fieldset key={group.id} className={group.items.length === 3 ? 'choices in-threes' : 'choices'}>
      <legend>{translateServerText(group.name)}</legend>
      <div>
        {group.items.map(item => (
          <button
            type="button"
            key={item.id}
            aria-pressed={pickedItems(value, group).includes(item.id)}
            onClick={() => onChange(toggle(value, group, item.id))}
          >
            {item.size ? (
              <span className="ratio">
                <i
                  style={{
                    width: item.size[0] / PIXELS_PER_RATIO_UNIT,
                    height: item.size[1] / PIXELS_PER_RATIO_UNIT,
                  }}
                />
              </span>
            ) : (
              <Sample src={`/samples/options/${kind}/${group.id}-${item.id}.webp`} />
            )}
            {translateServerText(item.name)}
          </button>
        ))}
      </div>
    </fieldset>
  ));
}

const pickedItems = (picks: Picks, group: OptionGroup): string[] => [picks[group.id] ?? []].flat();

function toggle(picks: Picks, group: OptionGroup, item: string): Picks {
  const picked = pickedItems(picks, group);
  const { [group.id]: _, ...others } = picks;
  if (!picked.includes(item)) {
    return { ...others, [group.id]: group.multi ? [...picked, item] : item };
  }
  const left = picked.filter(other => other !== item);
  return left.length ? { ...others, [group.id]: left } : others;
}

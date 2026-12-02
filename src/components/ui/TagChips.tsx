import { useState } from 'react';
import { Chip } from 'framework7-react';
import { Plus } from 'lucide-react';
import { titleCase } from '../../lib/recipe';
import { inlineIcon } from './icons';

type Props = {
  /** every tag to offer (the ones already used, A–Z) */
  all: string[];
  /** the recipe's tags */
  tags: string[];
  onChange: (tags: string[]) => void;
};

/** A typed tag as it's kept: lowercase, no leading #. */
export const cleanTag = (t: string) => t.trim().replace(/^#+/, '').toLowerCase();

/**
 * A recipe's tags as one set of chips (the editor and Type and Tags, #189): every tag already used, tap to toggle, and
 * "+ Add tag" at the end, a dashed chip you type a new one into (Return, or leaving the field, adds it, selected).
 */
export default function TagChips({ all, tags, onChange }: Props) {
  const [newTag, setNewTag] = useState('');
  const toggle = (t: string) => onChange(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t]);
  const add = () => {
    const t = cleanTag(newTag);
    if (t && !tags.includes(t)) onChange([...tags, t]);
    setNewTag('');
  };
  const shown = [...new Set([...all, ...tags])].sort();
  return (
    <div className="ck-chips">
      {shown.map((t) => (
        <Chip key={t} text={titleCase(t)} className={`ck-chip ${tags.includes(t) ? 'ck-chip-on' : ''}`} onClick={() => toggle(t)} />
      ))}
      <label className="ck-tag-add">
        <Plus {...inlineIcon} />
        {/* the field is exactly as wide as its text (the placeholder, or what's typed so far): an invisible copy of the
            text sizes the cell the input fills */}
        <span className="ck-tag-sizer" data-value={newTag || 'Add tag'}>
          <input
            type="text"
            value={newTag}
            placeholder="Add tag"
            aria-label="Add a tag"
            autoCapitalize="off"
            enterKeyHint="done"
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
            onBlur={add}
          />
        </span>
      </label>
    </div>
  );
}

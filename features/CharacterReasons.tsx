import { characterReasons, type CharacterReason } from '../services/character-reasons';

export function CharacterReasonPicker({ name, selected, disabled, onChange }: {
  name: string;
  selected: CharacterReason[];
  disabled?: boolean;
  onChange: (reasons: CharacterReason[]) => void;
}) {
  return <fieldset className="character-reason-picker" disabled={disabled}>
    <legend>What made {name} a favorite?</legend>
    <div className="character-reason-options">
      {characterReasons.map(([id, label]) => <button key={id} type="button" aria-pressed={selected.includes(id)} onClick={() => {
        onChange(selected.includes(id) ? selected.filter(reason => reason !== id) : [...selected, id]);
      }}>{label}</button>)}
    </div>
  </fieldset>;
}

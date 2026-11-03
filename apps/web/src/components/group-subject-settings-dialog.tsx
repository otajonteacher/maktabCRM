'use client';
import { Button as UiButton, Input as UiInput } from "./compact-ui";


import { Dialog } from './student-controls';

type SubjectRow = {
    id: string;
    name: string;
    code: string;
    checked: boolean;
    activeGroups?: number;
};

// Shared presentation keeps class and level subject settings visually identical.
// Each caller retains its own authorized API, version checks and save state.
export function GroupSubjectSettingsDialog({ title, description, rows, busy, error, onToggle, onClose }: {
    title: string;
    description: string;
    rows: SubjectRow[];
    busy: boolean;
    error: string;
    onToggle: (id: string) => void;
    onClose: () => void;
}) {
    return <Dialog title={title} className="cg-dialog cg-subject-dialog school-settings settings-design" onClose={onClose}>
        <p className="ss-help">{description}</p>
        {error && <p className="alert error" role="alert">{error}</p>}
        <div className="cg-subject-list" aria-busy={busy}>
            {rows.map(s => <label key={s.id}>
                <UiInput type="checkbox" checked={s.checked} disabled={busy || s.checked && (s.activeGroups ?? 0) > 0} onChange={() => onToggle(s.id)} />
                <span>{s.name}<small>{(s.activeGroups ?? 0) > 0 ? s.activeGroups + ' ta amaldagi guruh bor · guruhlarni saqlash uchun belgi olinmaydi' : s.code}</small></span>
            </label>)}
        </div>
        <footer><UiButton className="ss-secondary" disabled={busy} onClick={onClose}>Yopish</UiButton></footer>
    </Dialog>;
}

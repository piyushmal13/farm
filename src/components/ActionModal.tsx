import { useState } from 'react';
import { X } from 'lucide-react';

export interface ModalField {
  key: string;
  label: string;
  type?: 'text' | 'number';
  defaultValue?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
}

export interface ActionModalConfig {
  title: string;
  subtitle?: string;
  confirmLabel?: string;
  danger?: boolean;
  fields?: ModalField[];
  onConfirm: (values: Record<string, string>) => Promise<void> | void;
}

export function ActionModal({
  config,
  onClose
}: {
  config: ActionModalConfig;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const f of config.fields || []) {
      init[f.key] = f.defaultValue ?? '';
    }
    return init;
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await config.onConfirm(values);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save. Check the entry.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="card-header">
          <div>
            <div style={{ fontWeight: 800, fontSize: '1rem' }}>{config.title}</div>
            {config.subtitle && (
              <div style={{ fontSize: '0.78rem', color: 'var(--muted)', marginTop: 2 }}>{config.subtitle}</div>
            )}
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="list-stack">
          {error && <div role="alert">{error}</div>}
          {(config.fields || []).map((f) => (
            <div key={f.key} className="field">
              <label>{f.label}</label>
              {f.options ? (
                <select value={values[f.key]} onChange={e => setValues({ ...values, [f.key]: e.target.value })}>
                  {f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : <input
                type={f.type || 'text'}
                step={f.type === 'number' ? 'any' : undefined}
                value={values[f.key] ?? ''}
                placeholder={f.placeholder}
                onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
              />}
            </div>
          ))}

          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`btn ${config.danger ? 'btn-danger' : 'btn-primary'}`}
              style={{ flex: 1 }}
            >
              {busy ? 'Saving...' : config.confirmLabel || 'Confirm'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

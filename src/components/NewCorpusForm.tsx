import { useState } from 'react';
import { Scale, Loader2 } from 'lucide-react';
import { supabase, isBackendConfigured } from '@/lib/supabase';

interface Props {
  onCreated: (corpusId: string) => void;
}

export default function NewCorpusForm({ onCreated }: Props) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Give the corpus a name first.');
      return;
    }
    if (!isBackendConfigured) {
      setError('The app is not connected to its backend. Reload after the project is rebuilt.');
      return;
    }
    setSaving(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('corpora')
      .insert({ name: name.trim() })
      .select('id')
      .single();
    setSaving(false);
    if (err || !data) {
      setError(err?.message ?? 'Could not create the corpus.');
      return;
    }
    setName('');
    onCreated(data.id);
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <label htmlFor="corpus-name" className="label">
        New corpus name
      </label>
      <div className="mt-1 flex flex-col gap-2 sm:flex-row">
        <input
          id="corpus-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. EU–US privacy corpus 2026"
          className="input flex-1"
          aria-describedby={error ? 'corpus-name-error' : undefined}
        />
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Scale className="h-4 w-4" aria-hidden />
          )}
          Create corpus
        </button>
      </div>
      {error && (
        <p id="corpus-name-error" role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </form>
  );
}

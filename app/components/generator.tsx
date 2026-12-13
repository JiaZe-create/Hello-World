'use client';
import { useState, useTransition, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createCaption } from '../caption-actions';
import { STYLES, type CaptionStyle } from '@/lib/caption-shared';

type Draft = {
  id: string;
  scene: string;
  style: CaptionStyle;
  status: 'failed' | 'pending';
  prompt: string;
  remix_of: string | null;
};

type Props = {
  dailyScene: string;
  initialScene?: string;
  remixOf?: string;
  connected: boolean;
  drafts: Draft[];
};

export default function Generator({ dailyScene, initialScene = '', remixOf = '', connected, drafts }: Props) {
  const [scene, setScene] = useState(initialScene || dailyScene);
  const [style, setStyle] = useState<CaptionStyle>('dry');
  const [sourceId, setSourceId] = useState(remixOf);
  const [restored, setRestored] = useState(false);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const requestId = useRef('');
  const sceneInput = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();

  function loadScene(text: string, draft?: Draft) {
    setScene(text);
    setSourceId(draft?.remix_of ?? '');
    if (draft) setStyle(draft.style);
    setRestored(!!draft);
    setError('');
    requestId.current = '';
    sceneInput.current?.focus();
  }

  function submit(form: FormData) {
    startTransition(async () => {
      setError('');
      setRestored(false);
      requestId.current ||= crypto.randomUUID();
      form.set('request_id', requestId.current);
      form.set('style', style);
      form.set('remix_of', sourceId);
      try {
        const result = await createCaption(form);
        if (result.error) {
          setError(result.error);
          requestId.current = '';
          return;
        }
        router.push(`/captions/${result.id}`);
        router.refresh();
      } catch {
        // A lost response may still have completed. Keep the same ID on resubmit.
        setError('Connection lost. Check My captions before retrying. Your request may still finish.');
      }
    });
  }

  return <>
    {sourceId && <p className="remix-note">Remixing a community scene. Try a different tone.</p>}
    <form action={submit} className="generator">
      {!connected && <p className="connection-notice" role="status">AI generation is awaiting its API connection. You can still explore and rate published captions.</p>}
      {restored && <p className="pending-note" role="status">Scene and tone restored. Review them before starting a new generation.</p>}
      <div className="generator-top">
        <label htmlFor="scene">Set the scene</label>
        <button type="button" className="small-link" disabled={pending} onClick={() => loadScene(dailyScene)}>Use today’s prompt ↻</button>
      </div>
      <textarea ref={sceneInput} id="scene" name="scene" minLength={10} maxLength={500} required value={scene}
        onChange={e => { setScene(e.target.value); requestId.current = ''; }} disabled={pending} rows={5} aria-describedby="scene-help" />
      <div id="scene-help" className="input-help"><span>A real-life moment, minus anyone’s private details.</span><span>{scene.length}/500</span></div>
      <button type="button" disabled={pending} className="small-link start-fresh" onClick={() => loadScene('')}>Write my own scene</button>
      <fieldset disabled={pending}>
        <legend>Choose the energy</legend>
        <div className="tone-options">{STYLES.map(s =>
          <label className={style === s ? 'active' : ''} key={s}>
            <input type="radio" name="tone" value={s} checked={style === s} onChange={() => { setStyle(s); requestId.current = ''; }} />
            {s}<small>{s === 'dry' ? 'Understated & witty' : s === 'chaotic' ? 'Dramatic & playful' : 'Warm & self-aware'}</small>
          </label>
        )}</div>
      </fieldset>
      <button disabled={pending || !connected || scene.trim().length < 10} className="button generate-button">
        {pending ? 'Finding the punchline…' : 'Generate & publish'} <span aria-hidden="true">✦</span>
      </button>
      <p className="tiny">Your scene and AI caption will be public. Up to 10 generations per 24 hours.</p>
      {pending && <p className="pending-note" role="status">The AI can take up to 45 seconds. Keep this page open while your caption is being created.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>

    {drafts.length > 0 && <details className="drafts">
      <summary>Recent unfinished requests ({drafts.length})</summary>
      {drafts.map(draft => <details key={draft.id} className="prompt-details">
        <summary>{draft.status === 'failed' ? 'Couldn’t finish' : 'Pending / interrupted'} · {draft.style} · {draft.id.slice(0, 8)} — {draft.scene}</summary>
        {draft.status === 'failed' &&
          <button type="button" className="small-link mt-3" disabled={pending} onClick={() => loadScene(draft.scene, draft)}>
            Restore scene &amp; tone
          </button>}
        <pre>{draft.prompt}</pre>
      </details>)}
      <p className="tiny">Restoring is private. Selecting Generate &amp; publish uses a new attempt. For pending requests, check My published captions before trying again.</p>
    </details>}
  </>;
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { sanitizeUrl, type AssetRecord, type MediaValue, type LoomDataSource } from '@mimicak/pageloom-core';
import { FileText, ImagePlus, Upload } from 'lucide-react';
import { useEditorOptional, type ControlProps } from '../context';
import { Button, cx, Dialog } from '../ui';

export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size < 0) return '';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(size < 10240 ? 1 : 0)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

const isImage = (asset: AssetRecord) => asset.mime.startsWith('image/');

interface AssetPickerProps {
  dataSource: LoomDataSource;
  onPick(asset: AssetRecord): void;
  onClose(): void;
  /** Only offer images. Default true. */
  imagesOnly?: boolean;
}

/** Dialog that lists the host's assets and uploads new ones through the data source. */
export function AssetPicker({ dataSource, onPick, onClose, imagesOnly = true }: AssetPickerProps) {
  const [assets, setAssets] = useState<AssetRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(0);
  const [query, setQuery] = useState('');
  const [over, setOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const alive = useRef(true);

  const refresh = useCallback(() => {
    setError(null);
    dataSource.listAssets().then(
      (items) => alive.current && setAssets(items),
      (reason: unknown) => {
        if (!alive.current) return;
        setAssets([]);
        setError(`The files could not be loaded. ${reason instanceof Error ? reason.message : ''}`.trim());
      },
    );
  }, [dataSource]);

  useEffect(() => {
    alive.current = true;
    refresh();
    return () => {
      alive.current = false;
    };
  }, [refresh]);

  const upload = async (files: FileList | File[] | null) => {
    const list = Array.from(files ?? []);
    if (list.length === 0) return;
    setError(null);
    setUploading((count) => count + list.length);
    for (const file of list) {
      try {
        const record = await dataSource.uploadAsset(file, file.name);
        if (!alive.current) return;
        setAssets((current) => [record, ...(current ?? []).filter((asset) => asset.id !== record.id)]);
      } catch (reason) {
        if (!alive.current) return;
        setError(`“${file.name}” could not be uploaded. ${reason instanceof Error ? reason.message : ''}`.trim());
      } finally {
        if (alive.current) setUploading((count) => count - 1);
      }
    }
  };

  const needle = query.trim().toLowerCase();
  const visible = (assets ?? []).filter(
    (asset) => (!imagesOnly || isImage(asset)) && (!needle || asset.name.toLowerCase().includes(needle)),
  );

  return (
    <Dialog title="Choose a file" onClose={onClose} size="large">
      <div
        className={cx('lme-assets', over && 'lme-is-over')}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          void upload(event.dataTransfer.files);
        }}
      >
        <div className="lme-assets__bar">
          <input
            className="lme-input"
            type="search"
            aria-label="Search files"
            placeholder="Search files"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <input
            ref={fileInput}
            type="file"
            hidden
            multiple
            accept={imagesOnly ? 'image/*' : undefined}
            onChange={(event) => {
              void upload(event.target.files);
              event.target.value = '';
            }}
          />
          <Button variant="primary" onClick={() => fileInput.current?.click()} disabled={uploading > 0}>
            <Upload size={14} aria-hidden="true" />
            {uploading > 0 ? 'Uploading…' : 'Upload'}
          </Button>
        </div>
        {error ? (
          <p className="lme-alert lme-alert--error" role="alert">
            {error}
          </p>
        ) : null}
        {assets === null ? (
          <p className="lme-empty" role="status">
            Loading files…
          </p>
        ) : visible.length === 0 ? (
          <p className="lme-empty">
            {needle ? 'No file matches the search.' : 'No files yet. Upload one, or drop files here.'}
          </p>
        ) : (
          <ul className="lme-assets__grid">
            {visible.map((asset) => (
              <li key={asset.id}>
                <button type="button" className="lme-assets__item" onClick={() => onPick(asset)} title={asset.name}>
                  <span className="lme-assets__thumb">
                    {isImage(asset) ? (
                      <img src={sanitizeUrl(asset.url, { allowDataImages: true })} alt="" loading="lazy" />
                    ) : (
                      <FileText size={28} aria-hidden="true" />
                    )}
                  </span>
                  <span className="lme-assets__name">{asset.name}</span>
                  <span className="lme-assets__meta">
                    {asset.width && asset.height ? `${asset.width}×${asset.height} · ` : ''}
                    {formatBytes(asset.size)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

export function MediaControl({ id, field, value, onChange }: ControlProps<MediaValue>) {
  const env = useEditorOptional();
  const [picking, setPicking] = useState(false);
  const media: MediaValue | undefined =
    value && typeof value === 'object' ? value : typeof value === 'string' && value ? { url: value } : undefined;
  const safeUrl = media?.url ? sanitizeUrl(media.url, { allowDataImages: true }) : '';

  const update = (patch: Partial<MediaValue>) => {
    const next: MediaValue = { url: '', ...media, ...patch };
    if (!next.alt) delete next.alt;
    onChange(next.url ? next : undefined);
  };

  return (
    <div className="lme-media">
      <div className="lme-media__preview">
        {safeUrl ? <img src={safeUrl} alt="" /> : <ImagePlus size={22} aria-hidden="true" />}
      </div>
      <div className="lme-media__actions">
        {env ? (
          <Button onClick={() => setPicking(true)}>{media?.url ? 'Replace' : 'Choose file'}</Button>
        ) : null}
        {media?.url ? (
          <Button variant="ghost" onClick={() => onChange(undefined)}>
            Remove
          </Button>
        ) : null}
      </div>
      <input
        id={id}
        className="lme-input"
        type="url"
        spellCheck={false}
        aria-label={`${field.label ?? 'Image'} address`}
        placeholder={field.placeholder ?? 'Or paste an image address'}
        value={media?.url ?? ''}
        onChange={(event) => {
          const url = event.target.value;
          // A typed address is no longer the picked asset: drop its id and size.
          onChange(url ? { url, ...(media?.alt ? { alt: media.alt } : {}) } : undefined);
        }}
      />
      {media?.url ? (
        <label className="lme-media__alt">
          <span className="lme-field__label">Alternative text</span>
          <input
            className="lme-input"
            type="text"
            value={media.alt ?? ''}
            placeholder="Describe the image for people who cannot see it"
            onChange={(event) => update({ alt: event.target.value })}
          />
        </label>
      ) : null}
      {picking && env ? (
        <AssetPicker
          dataSource={env.dataSource}
          onClose={() => setPicking(false)}
          onPick={(asset) => {
            setPicking(false);
            const next: MediaValue = { url: asset.url, id: asset.id };
            if (asset.width) next.width = asset.width;
            if (asset.height) next.height = asset.height;
            if (media?.alt) next.alt = media.alt;
            onChange(next);
          }}
        />
      ) : null}
    </div>
  );
}

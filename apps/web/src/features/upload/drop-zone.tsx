'use client';

import { useRef, useState, type DragEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icons';

const sizeText = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

export function DropZone(props: {
  /** The file being uploaded, if any. */
  upload: { name: string; size: number; percent: number } | null;
  disabled: boolean;
  /** About how many pages the CV limit allows. */
  pages: number;
  onFiles: (files: ArrayLike<File>) => void;
}) {
  const { upload, disabled } = props;
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const accepting = !disabled && !upload;

  const drag = (e: DragEvent) => {
    // Without this the browser opens the dropped file and leaves the page.
    e.preventDefault();
    setOver(accepting && e.type === 'dragover');
  };

  return (
    <div
      className={over ? 'drop over' : 'drop'}
      onDragOver={drag}
      onDragLeave={drag}
      onDrop={(e) => {
        drag(e);
        if (accepting) props.onFiles(e.dataTransfer.files);
      }}
    >
      <Icon name="upload" />
      {upload ? (
        <div className="filebox">
          <b>{upload.name}</b>
          <small>{sizeText(upload.size)}</small>
          <progress max={100} value={upload.percent} aria-label="Upload progress" />
          <small role="status">{upload.percent < 100 ? `Uploading ${upload.percent}%` : 'Reading your CV…'}</small>
        </div>
      ) : (
        <>
          <strong>Drop your CV here</strong>
          <Button disabled={disabled} onClick={() => input.current!.click()}>
            Choose file
          </Button>
          <small>PDF, up to 4 MB and about {props.pages} pages</small>
          <input
            ref={input}
            data-testid="file-input"
            type="file"
            accept=".pdf,application/pdf"
            hidden
            onChange={(e) => {
              if (e.target.files?.length) props.onFiles(e.target.files);
              // So that choosing the same file again is a change again.
              e.target.value = '';
            }}
          />
        </>
      )}
    </div>
  );
}

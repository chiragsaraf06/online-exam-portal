import { useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';

type Props = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  busy?: boolean;
  destructive?: boolean;
  requireText?: string;
  onConfirm: (typedText: string) => void;
  onClose: () => void;
};

export function ConfirmDialog({ open, title, description, confirmLabel, busy = false, destructive = false, requireText, onConfirm, onClose }: Props) {
  const [typedText, setTypedText] = useState('');
  useEffect(() => { if (!open) setTypedText(''); }, [open]);
  return <Dialog open={open} onOpenChange={value => { if (!value && !busy) onClose(); }}>
    <DialogContent className="portal-dialog" showCloseButton={!busy}>
      <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
      {requireText && <label className="dialog-confirm-field">Type <strong>{requireText}</strong> to confirm<input autoComplete="off" spellCheck={false} value={typedText} onChange={event => setTypedText(event.target.value)} aria-label="Type the exam title to confirm deletion" /></label>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="button" variant={destructive ? 'destructive' : 'default'} onClick={() => onConfirm(typedText)} disabled={busy || !!requireText && typedText !== requireText}>{busy ? 'Working…' : confirmLabel}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

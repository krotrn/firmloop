"use client";

import { Loader2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function RollbackDialog({
  versionNumber,
  pending,
  onConfirm,
  onClose,
}: {
  versionNumber: number | null;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const label = versionNumber != null ? `v${versionNumber}` : "this version";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Deploy {label}?</DialogTitle>
          <DialogDescription>
            The board is re-flashed with {label} and tested; if a check fails
            the board goes back to what it ran before. In virtual mode it is
            reloaded and tested.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={onConfirm} disabled={pending}>
            {pending && (
              <Loader2Icon className="animate-spin" data-icon="inline-start" />
            )}
            Deploy
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

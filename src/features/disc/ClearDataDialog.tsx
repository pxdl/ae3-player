import { useRef } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { Dialog } from "../../shared/ui/Dialog.tsx";
import { useDisc } from "./use-disc.ts";
import styles from "./ClearDataDialog.module.css";

export function ClearDataDialog({ open, onClose }: { open: boolean; onClose(): void }) {
    const { controller } = useDisc();
    const cancel = useRef<HTMLButtonElement>(null);
    return <Dialog open={open} title="Clear local data?" onClose={onClose} initialFocusRef={cancel}>
        <p>Remove this disc’s cached assets from this browser and close the session.
            Your ISO file will not be changed.</p>
        <div className={styles.actions}>
            <Button ref={cancel} onClick={onClose}>Cancel</Button>
            <Button variant="danger" onClick={() => {
                onClose();
                void controller.clear();
            }}>Clear local data</Button>
        </div>
    </Dialog>;
}

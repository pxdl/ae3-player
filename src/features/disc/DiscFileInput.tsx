import type { Ref } from "react";
import { useDisc } from "./use-disc.ts";

export function DiscFileInput({ inputRef }: { inputRef: Ref<HTMLInputElement> }) {
    const { controller } = useDisc();
    return <input ref={inputRef} hidden type="file" accept=".iso,application/x-iso9660-image"
        aria-label="Choose ISO" onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void controller.open(file);
        }} />;
}

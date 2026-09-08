import { useEffect, useRef, useState } from "react";
import type { AudioSession } from "../../core/audio/audio-session.ts";
import { friendlyError } from "../../core/disc/disc.ts";
import { Button } from "../../shared/ui/Button.tsx";
import styles from "./AudioSelfTest.module.css";

export function AudioSelfTest({ audio }: { audio: AudioSession }) {
    const [output, setOutput] = useState(["press-play-to-test-audio-unlock"]);
    const timer = useRef<number | undefined>(undefined);
    const generation = useRef(0);
    const line = output.join(" | ");
    useEffect(() => {
        document.title = line;
    }, [line]);
    useEffect(() => () => {
        generation.current++;
        window.clearTimeout(timer.current);
    }, []);
    function play(): void {
        const job = ++generation.current;
        window.clearTimeout(timer.current);
        setOutput(["click:yes"]);
        const pending = audio.ensurePlayer();
        void pending.then(player => {
            if (generation.current !== job) return;
            setOutput(["click:yes", "setup:ok", `ctx:${player.ctx.state}`]);
            timer.current = window.setTimeout(() => {
                if (generation.current === job) setOutput(previous => [...previous, `after-click:${player.ctx.state}`]);
            }, 800);
        }).catch(error => {
            if (generation.current === job) setOutput(["click:yes", `setup:FAIL ${friendlyError(error)}`, "Allow audio for this site and check that a content blocker is not blocking the synth. Then press Play again."]);
        });
    }
    return <main className={styles.test}>
        <h1>Audio self-test</h1>
        <p>Press Play to check AudioWorklet and WebAssembly startup without a disc.</p>
        <Button variant="primary" onClick={play}>Play</Button>
        <p role="status" className={styles.output}>{line}</p>
    </main>;
}

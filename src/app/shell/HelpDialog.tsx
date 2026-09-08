import { useRef } from "react";
import type { ReactElement } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { Dialog } from "../../shared/ui/Dialog.tsx";
import styles from "./HelpDialog.module.css";

export interface HelpDialogProps {
    open: boolean;
    onClose: () => void;
}

export function HelpDialog({ open, onClose }: HelpDialogProps): ReactElement {
    const closeRef = useRef<HTMLButtonElement>(null);
    return (
        <Dialog
            open={open}
            title="Audio playback help"
            onClose={onClose}
            initialFocusRef={closeRef}
        >
            <div className={styles.content}>
                <p className={styles.note}>Press H or Escape to close.</p>
                <section>
                    <h3>The audio engine</h3>
                    <p>Asset Lab reimplements the game's PS2 sound driver. It decodes streaming ADPCM, runs the SPU2 envelopes and gaussian resampler, applies the driver's integer volume and pan math, and reproduces the hardware reverb network. The browser reads the banks, sequences, and tables from your own disc, including tables stored in the game's IRX modules. Playback runs on the SPU2's 48000&nbsp;Hz clock.</p>
                </section>
                <section>
                    <h3>Sound-effect requests <small>(SE tab)</small></h3>
                    <p>Each sound-effect bank has a two-level sequence table. Expand a bank to see its outer bank and inner request coordinates. Loading a request runs its complete bytecode through the same 48-voice synth used by BGM. VOL is the value supplied by the gameplay caller before positional attenuation. Asset Lab has no scene distance to apply, so the same effect may sound quieter during the game.</p>
                </section>
                <section>
                    <h3>Event score and source audio</h3>
                    <p>The event score lists commands, not decoded samples. A short score can start a looped ADPCM sample or SPU2 noise voice that keeps playing until its sustain envelope reaches silence. The source data is still looped even if the event stream never jumps. Some envelopes are extremely slow: Arabian requests 25:1 and 28:0 run for about 39.8 hours, which is effectively continuous during normal play.</p>
                    <p><code>STREAM JUMP</code> is different. It repeats the request bytecode and is the only kind of loop that wraps the transport bar. The L key controls an infinite stream jump; it does not stop a sample from following its own loop points. When only the source loops, the transport reaches the end of the event track and stays there while the sound continues. You can still seek within the event score.</p>
                </section>
                <section>
                    <h3>Event markers</h3>
                    <p><code>1</code> marks a one-shot sample, <code>L</code> a looped sample, <code>N</code> an SPU2 noise source, and <code>R</code> a tone sent to reverb. An open <code>STOP Pnn Knn</code> marker is a velocity-zero command that stops a matching live program and key; it does not start a sound. LFO DEPTH, LFO RATE, VELOCITY, PAN, and GLIDE are commands from the authored bytecode. Amber marks long-running loops and noise. When a source runs longer than a useful export, choose an explicit 10, 30, or 60 second limit.</p>
                </section>
                <section>
                    <h3>Music volume <small>(VOL NN AUTH, keys − = A)</small></h3>
                    <p>The driver starts with song volume 127, but the game does not play its music that loud. Every cue calculates <code>songvol = trunc(127 × volume_scale × options_slider × dolby)</code>. The per-song <code>volume_scale</code> comes from the game's BGM database and ranges from 0.28 to 0.56. Sony set it separately for each song. At 127, dense songs overdrive the 16-bit mix bus. At the authored levels, only occasional transients clip, just as they do on the console. Use − and = to adjust the value, then A to restore the authored setting.</p>
                </section>
                <section>
                    <h3>Music ducking <small>(key D)</small></h3>
                    <p>The game lowers music to 70&nbsp;percent during cutscenes and monkey-phone calls. It fades down over half a second and returns over two seconds. The game advances this linear ramp once per frame and sends each new volume to the driver. It keeps separate groups for cutscenes and phone calls, but the groups use the same settings and never overlap during play. Asset Lab uses one toggle for both. While it is active, the VOL dial follows the game's cue-volume layer at the authored scale. The −, =, and A keys return to manual volume.</p>
                </section>
                <section>
                    <h3>Timing <small>(key T)</small></h3>
                    <p>The console runs its sequencers from the 60&nbsp;Hz sound-thread callback. Events due during one callback fire together on a 16.7&nbsp;ms grid. Sound-effect bytecode uses 480 ticks per second, so each console callback spans eight ticks. EXACT plays events at their authored 480&nbsp;Hz positions and is the default for listening. TICK reproduces the console's callback bursts and is the useful setting for capture comparisons.</p>
                </section>
                <section>
                    <h3>Music loops <small>(key L)</small></h3>
                    <p>MIDI CC99 values 20 and 30 mark the loop start and end. The game's sequence walker consumes them before they reach the sound driver. The console repeats music indefinitely. Sixty-four songs have one marker pair; the four Genie Dancer jingles are meant to play once. The export menu can repeat the loop body any number of times.</p>
                </section>
                <section>
                    <h3>Voice slots <small>(the 48-cell grid)</small></h3>
                    <p>The SPU2 has 48 hardware voices shared by music and sound effects. The driver assigns them round-robin and never steals a voice that is already playing. If every slot is busy, it drops the new note. A voice becomes free only on a 60&nbsp;Hz tick after its envelope falls below 2. The busiest music in the game reaches 31 voices with exact timing and 33 with tick timing, so no music note is dropped.</p>
                </section>
                <section>
                    <h3>Live source loops <small>(SE tab)</small></h3>
                    <p>A request can repeat its 480&nbsp;Hz bytecode while each hardware voice follows its own ADPCM loop and ADSR envelope. The live rows read decoder state rather than estimating from elapsed time. At a loop seam, the source marker returns to the embedded loop start and the seam count rises, but the envelope continues without restarting. These rows are monitors, not seek controls. The request transport and <code>STREAM JUMP</code> remain separate request-level coordinates.</p>
                </section>
                <section>
                    <h3>Reverb <small>(keys R , .)</small></h3>
                    <p>The game selects the SPU2's STUDIO_C reverb preset at depth 30 during boot and never changes it. Only flagged tones enter the wet bus, but they remain in the dry mix because reverb is a send. The network runs at 24&nbsp;kHz behind the hardware's 39-tap half-band filter. Asset Lab's depth control is only for comparison; the game itself never moves it.</p>
                </section>
                <section>
                    <h3>Gaussian and bright resampling <small>(key G)</small></h3>
                    <p>The SPU2 resamples each voice with a four-tap gaussian kernel. It sounds darker than a modern resampler and can produce audible aliasing when a note plays below its root pitch. That grit is part of the console's sound. BRIGHT uses a Catmull-Rom kernel with cleaner treble, but it does not match the hardware. Authored exports always use gaussian resampling.</p>
                </section>
                <section>
                    <h3>Clipping and driver quirks</h3>
                    <p>The chip adds voices on a saturating 16-bit bus, so dense passages can crunch on the real hardware. Authored volumes reduce this to rare transient clipping. The CLIP counter and red waveform columns mark every saturated sample.</p>
                    <p>Velocity is linear because the banks use an identity velocity curve. Pan is not constant power, so a centered tone is about 2.5&nbsp;dB louder than one panned fully left or right. Both behaviors come from the driver and are reproduced as written.</p>
                </section>
                <div className={styles.actions}>
                    <Button ref={closeRef} onClick={onClose}>Close help</Button>
                </div>
            </div>
        </Dialog>
    );
}

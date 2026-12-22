import { KeyboardGeometryEngine } from "./keyboard_geometry";

/** One playable note in the S1/S2 demo exercise. */
export interface PlayNote {
  midi: number;
  name: string;
  keyLabel: string;
  beat: number;
}

/**
 * S1/S2 demo song engine, extended for S3 hand sections.
 * Why this exists: MidiAnalyzer.extractNotesFromFile supplies SMF note events
 * (see dashboard /api/play/song), but the playable range is clamped to C4-C5.
 * This engine supplies a deterministic C-major exercise so the Wait-Mode loop
 * stays playable with a demo fallback.
 * Labels reuse KeyboardGeometryEngine.midiToNoteName (single source).
 * Hand sections reuse the same backing so toolbar toggles never desync.
 */
export type PlayLabelMode = "both" | "note" | "key";

export class PlaySongEngine {
  public static readonly rangeMin = 60;
  public static readonly rangeMax = 72;
  public static readonly labelModes: PlayLabelMode[] = ["both", "note", "key"];
  private static readonly demoMidi = [60, 62, 64, 65, 67, 69, 71, 72];
  private static readonly demoKeys = ["A", "S", "D", "F", "G", "H", "J", "K"];
  private static readonly demoSharps: Record<number, string> = {
    61: "W",
    63: "E",
    66: "T",
    68: "Y",
    70: "U",
  };

  public static getOctave(): PlayNote[] {
    return this.demoMidi.map((midi, i) => ({
      midi,
      name: KeyboardGeometryEngine.midiToNoteName(midi),
      keyLabel: this.demoKeys[i],
      beat: i,
    }));
  }

  public static keyLabelForMidi(midi: number): string {
    const white = this.demoMidi.indexOf(midi);
    if (white !== -1) return this.demoKeys[white];
    return this.demoSharps[midi] ?? "?";
  }

  public static noteName(midi: number): string {
    return KeyboardGeometryEngine.midiToNoteName(midi);
  }

  public static isPlayable(midi: number): boolean {
    return midi >= this.rangeMin && midi <= this.rangeMax;
  }

  public static transposeToBase(midis: number[], base: number): number[] {
    const delta = base - 60;
    return midis.map((m) => m + delta).filter((m) => m >= base && m <= base + 12);
  }

  public static readonly handColors = { left: "#4ade80", right: "#c084fc" } as const;

  public static handForIndex(index: number, total: number, hand: "left" | "right" | "both"): "left" | "right" {
    if (hand !== "both") return hand;
    return index < Math.ceil(total / 2) ? "left" : "right";
  }

  public static fitToOctave(midis: number[], base: number): number[] {
    return midis.filter((m) => m >= base && m <= base + 12);
  }

  /** Wait-mode only: correct presses are Perfect, wrong presses are Miss. */
  public static judgmentForPress(expected: number, received: number): "Perfect" | "Miss" {
    return expected === received ? "Perfect" : "Miss";
  }

  /** S3 hand sections: left = first half, right = second half, both = full. */
  public static getHands(): { left: PlayNote[]; right: PlayNote[]; both: PlayNote[] } {
    const both = this.getOctave();
    return { left: both.slice(0, 4), right: both.slice(4), both };
  }

  public static midiForHand(hand: "left" | "right" | "both"): number[] {
    const sections = this.getHands();
    return sections[hand].map((n) => n.midi);
  }

  /**
   * S4 real-song wiring: builds playable notes from extracted SMF pitches.
   * Keeps only the C4–C5 octave the /play keyboard renders; labels reuse
   * the same single sources as the demo so hands never desync.
   */
  public static fromMidi(midis: number[]): PlayNote[] {
    return midis
      .filter((m) => this.isPlayable(m))
      .map((midi, i) => ({
        midi,
        name: this.noteName(midi),
        keyLabel: this.keyLabelForMidi(midi),
        beat: i,
      }));
  }
}

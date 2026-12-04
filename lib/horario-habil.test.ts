import { describe, expect, it } from "vitest";
import { ventanaDeRevision } from "./horario-habil";

// Diciembre 2026: Chile en horario de verano (UTC-3). 2026-12-04 es viernes.
const utc = (iso: string) => new Date(iso);
describe("ventanaDeRevision", () => {
  it("lunes 9:30 lee desde el cierre del viernes 19:00", () => {
    const v = ventanaDeRevision(utc("2026-12-07T12:30:00Z")); // lunes 09:30 Santiago
    expect(v.dentroDeHorario).toBe(true);
    expect(v.desde.toISOString()).toBe("2026-12-04T22:00:00.000Z"); // viernes 19:00
  });
  it("martes en horario lee desde el lunes 19:00", () => {
    const v = ventanaDeRevision(utc("2026-12-08T15:00:00Z")); // martes 12:00
    expect(v.dentroDeHorario).toBe(true);
    expect(v.desde.toISOString()).toBe("2026-12-07T22:00:00.000Z");
  });
  it("sábado está fuera y la ventana siguiente lee desde el viernes 19:00", () => {
    const v = ventanaDeRevision(utc("2026-12-05T15:00:00Z"));
    expect(v.dentroDeHorario).toBe(false);
    expect(v.motivo).toMatch(/fin de semana/i);
    expect(v.desde.toISOString()).toBe("2026-12-04T22:00:00.000Z");
    expect(v.apertura.toISOString()).toBe("2026-12-07T12:00:00.000Z");
  });
  it("viernes 20:00 está fuera", () => {
    const v = ventanaDeRevision(utc("2026-12-04T23:00:00Z"));
    expect(v.dentroDeHorario).toBe(false);
    expect(v.desde.toISOString()).toBe("2026-12-04T22:00:00.000Z");
  });
  it("lunes 8:00 está fuera aún", () => {
    const v = ventanaDeRevision(utc("2026-12-07T11:00:00Z"));
    expect(v.dentroDeHorario).toBe(false);
    expect(v.desde.toISOString()).toBe("2026-12-04T22:00:00.000Z");
  });
  it("un feriado cuenta como no hábil: martes feriado, miércoles lee desde el lunes 19:00", () => {
    const v = ventanaDeRevision(utc("2026-12-09T13:00:00Z"), ["2026-12-08"]); // miércoles 10:00
    expect(v.dentroDeHorario).toBe(true);
    expect(v.desde.toISOString()).toBe("2026-12-07T22:00:00.000Z");
    expect(ventanaDeRevision(utc("2026-12-08T15:00:00Z"), ["2026-12-08"]).dentroDeHorario).toBe(false);
  });
});

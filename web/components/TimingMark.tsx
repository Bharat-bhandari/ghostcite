import { STATUS } from "@/lib/status";
import type { Severity, Status } from "@/lib/types";

/**
 * The whole encoding in 40×14px.
 *
 *   ──────┼──────      the horizontal rule is time, the tick is the notice
 *    ■    │            predates: mark clear to the left
 *         ▣            within lag: mark straddles the tick
 *         │      ■     post: mark clear to the right
 *   ╌╌╌╌╌╌┆╌╌╌╌╌╌      unknown: everything dashed
 *
 * Fill carries severity: solid = retraction, hollow = concern. In the unknown
 * column nothing is filled, because there is no timing to assert.
 *
 * Decorative: every row states its severity and timing in words as well.
 */
export function TimingMark({
  status,
  severity,
  className = "",
}: {
  status: Status;
  severity: Severity;
  className?: string;
}) {
  const { mark } = STATUS[status];
  const solid = severity === "retraction" && !mark.dashed;

  return (
    <span
      aria-hidden="true"
      className={`relative inline-block h-[14px] w-[40px] flex-none ${className}`}
    >
      {/* time axis */}
      <span
        className="absolute inset-x-0 top-[6.5px]"
        style={
          mark.dashed
            ? { height: 0, borderTop: `1px dashed ${mark.axis}` }
            : { height: "1px", background: mark.axis }
        }
      />
      {/* the retraction date */}
      <span
        className="absolute inset-y-0 left-[19px]"
        style={
          mark.dashed
            ? { width: 0, borderLeft: `1px dashed ${mark.tick}` }
            : { width: "1px", background: mark.tick }
        }
      />
      {/* the citation */}
      <span
        className="absolute top-[2px] h-[10px] w-[10px] box-border"
        style={{
          left: `${mark.left}px`,
          background: solid ? mark.ink : "transparent",
          border: mark.dashed
            ? `1.5px dashed ${mark.ink}`
            : solid
              ? "none"
              : `2px solid ${mark.ink}`,
        }}
      />
    </span>
  );
}

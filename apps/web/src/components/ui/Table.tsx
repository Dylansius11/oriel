import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

export interface TableProps {
  headers: ReadonlyArray<string>;
  children: ReactNode;
  minWidthClass?: string;
  className?: string;
}

export function Table({
  headers,
  children,
  minWidthClass = "min-w-[680px]",
  className,
}: TableProps) {
  return (
    <div className={cn("w-full overflow-x-auto", className)}>
      <table className={cn("w-full border-collapse text-left text-[14px]", minWidthClass)}>
        <thead>
          <tr className="border-b border-hairline bg-paper/75 font-roman text-[10px] tracking-[0.18em] text-muted">
            {headers.map((header) => (
              <th key={header} className="px-5 py-3 font-medium">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">{children}</tbody>
      </table>
    </div>
  );
}

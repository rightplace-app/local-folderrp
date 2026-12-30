// "Opening files": what a double-click opens each kind of file with.

import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@rightplace/ui";
import { ArrowLeft } from "lucide-react";

import { FILE_KINDS, usualOpener, type FileKind, type Opener, type OpenerChoice, type OpenWithChoices } from "./open-with.js";

export default function OpeningFiles({ choices, openers, onChange, onClose }: {
  choices: OpenWithChoices;
  /** The ways to open each kind, the usual one first. */
  openers: Record<FileKind, OpenerChoice[]>;
  onChange: (choices: OpenWithChoices) => void;
  onClose: () => void;
}) {
  return (
    <div className="comp-local-folder-opening absolute inset-0 z-40 flex flex-col bg-background">
      <div className="comp-local-folder-opening__toolbar flex shrink-0 items-center gap-2 border-b border-border px-3" style={{ height: "var(--toolbar-height)" }}>
        <Button variant="ghost" size="icon" className="comp-local-folder-opening__back size-7 shrink-0" onClick={onClose} title="Back to files">
          <ArrowLeft size={15} />
        </Button>
        <span className="comp-local-folder-opening__title font-medium">Opening files</span>
      </div>
      <div className="comp-local-folder-opening__kinds min-h-0 flex-1 overflow-auto">
        {FILE_KINDS.map(({ kind, label, extensions }) => (
          <div key={kind} className="comp-local-folder-opening__kind flex items-center gap-4 border-b border-border px-4 py-2">
            <div className="min-w-0 flex-1">
              <div className="comp-local-folder-opening__label">{label}</div>
              {extensions.length > 0 && (
                <div className="comp-local-folder-opening__extensions truncate opacity-70">
                  {extensions.slice(0, 5).join(", ")}{extensions.length > 5 ? " and more" : ""}
                </div>
              )}
            </div>
            <Select value={usualOpener(kind, choices, openers[kind]).choice.opener} onValueChange={(value) => onChange({ ...choices, [kind]: value as Opener })}>
              <SelectTrigger className="comp-local-folder-opening__choice w-56 shrink-0" aria-label={`Open ${label} with`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {openers[kind].map((entry) => <SelectItem key={entry.opener} value={entry.opener}>{entry.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        ))}
        <div className="comp-local-folder-opening__foot flex items-center gap-3 px-4 py-3">
          <span className="opacity-70">These choices are for this computer.</span>
          <Button variant="outline" size="sm" className="comp-local-folder-opening__reset" disabled={Object.keys(choices).length === 0} onClick={() => onChange({})}>Reset</Button>
        </div>
      </div>
    </div>
  );
}

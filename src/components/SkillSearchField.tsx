import { SearchIcon, XIcon } from "lucide-react";
import * as React from "react";
import { useApp } from "@/app/AppContext";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";
import { tr } from "@/shared/language";

export function SkillSearchField({
  value,
  onChange,
  inputRef,
  placeholder,
  className,
}: {
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  className: string;
}) {
  const { searchTrigger } = useApp();
  const previousTrigger = React.useRef(searchTrigger);
  React.useEffect(() => {
    if (previousTrigger.current !== searchTrigger) {
      previousTrigger.current = searchTrigger;
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [searchTrigger, inputRef]);

  const clear = () => {
    onChange("");
    inputRef.current?.focus();
  };
  const clearLabel = tr("清空搜索", "Clear search");

  return (
    <InputGroup className={className}>
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        ref={inputRef}
        aria-label={placeholder ?? tr("搜索名称或用途", "Search names or descriptions")}
        placeholder={placeholder ?? tr("搜索 Skill", "Search skills")}
        size="sm"
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !value || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.stopPropagation();
          clear();
        }}
      />
      <InputGroupAddon align="inline-end">
        {value ? (
          <Button
            aria-label={clearLabel}
            size="icon-xs"
            tabIndex={0}
            title={clearLabel}
            variant="ghost"
            onClick={clear}
          >
            <XIcon />
          </Button>
        ) : (
          <Kbd aria-hidden="true">{/mac/i.test(navigator.platform) ? "⌘F" : "Ctrl+F"}</Kbd>
        )}
      </InputGroupAddon>
    </InputGroup>
  );
}

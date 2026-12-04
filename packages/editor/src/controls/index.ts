import {
  CodeControl,
  NumberControl,
  SelectControl,
  SliderControl,
  TextareaControl,
  TextControl,
  ToggleControl,
} from './basic';
import { ColorControl } from './color';
import { IconControl } from './icon';
import { LinkControl } from './link';
import { MediaControl } from './media';
import { registerBuiltinControls } from './registry';
import { GroupControl, RepeaterControl } from './repeater';
import { RichTextControl } from './richtext';
import { SpacingControl } from './spacing';

/** The control for every built-in `ControlType`. */
export const builtinControls = {
  text: TextControl,
  textarea: TextareaControl,
  richtext: RichTextControl,
  number: NumberControl,
  slider: SliderControl,
  select: SelectControl,
  toggle: ToggleControl,
  color: ColorControl,
  media: MediaControl,
  link: LinkControl,
  icon: IconControl,
  spacing: SpacingControl,
  code: CodeControl,
  repeater: RepeaterControl,
  group: GroupControl,
};

registerBuiltinControls(builtinControls);

export { FieldList, type FieldListProps } from './FieldList';
export { listControlTypes, registerControl, resolveControl } from './registry';
export { AssetPicker } from './media';
export { ColorInput } from './color';
export { SidesInput, formatSpacing, parseSpacing } from './spacing';

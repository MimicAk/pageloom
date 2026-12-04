import type { WidgetDefinition } from '@pageloom/core';
import { container, divider, grid, spacer } from './layout';
import { alert, button, counter, heading, html, icon, iconBox, progress, socialIcons, testimonial, text } from './basic';
import { carousel, gallery, image, video } from './media';
import { accordion, form, navMenu, tabs } from './interactive';

export { Icon, resolveIcon, useKit, type IconProps, type WidgetKit } from './kit';
export type { ContainerProps, DividerProps, GridProps, SpacerProps } from './layout';
export type {
  AlertProps,
  ButtonProps,
  CounterProps,
  HeadingProps,
  HtmlProps,
  IconBoxProps,
  IconWidgetProps,
  ProgressProps,
  SocialIconsProps,
  SocialItem,
  TestimonialProps,
  TextProps,
} from './basic';
export type { CarouselProps, CarouselSlide, GalleryItem, GalleryProps, ImageProps, VideoProps } from './media';
export type { AccordionItem, AccordionProps, FormField, FormProps, NavItem, NavMenuProps, TabItem, TabsProps } from './interactive';

export {
  accordion,
  alert,
  button,
  carousel,
  container,
  counter,
  divider,
  form,
  gallery,
  grid,
  heading,
  html,
  icon,
  iconBox,
  image,
  navMenu,
  progress,
  socialIcons,
  spacer,
  tabs,
  testimonial,
  text,
  video,
};

/** Every built-in widget, in palette order. Pass to `defineLoom({ widgets: [...builtinWidgets, ...yours] })`. */
export const builtinWidgets: WidgetDefinition<any, any>[] = [
  container,
  grid,
  spacer,
  heading,
  text,
  button,
  image,
  icon,
  iconBox,
  divider,
  alert,
  testimonial,
  progress,
  socialIcons,
  html,
  video,
  gallery,
  carousel,
  tabs,
  accordion,
  counter,
  form,
  navMenu,
];

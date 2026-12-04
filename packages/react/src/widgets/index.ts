import type { WidgetCategory, WidgetDefinition } from '@mimicak/pageloom-core';
import { container, divider, grid, spacer } from './layout';
import { alert, button, counter, heading, html, icon, iconBox, progress, socialIcons, testimonial, text } from './basic';
import { carousel, gallery, image, video } from './media';
import { accordion, form, navMenu, tabs } from './interactive';
import { card, columns, section } from './structure';
import {
  badge,
  blockquote,
  codeBlock,
  iconList,
  imageBox,
  priceList,
  readMore,
  starRating,
  stats,
  steps,
  table,
  teamMember,
  timeline,
  tooltipText,
} from './content';
import {
  animatedHeadline,
  callToAction,
  countdown,
  flipBox,
  logoStrip,
  marquee,
  newsletter,
  priceTable,
  shareButtons,
} from './marketing';
import { faq, toggle } from './disclosure';
import { modal, offCanvas } from './overlay';
import { anchor, backToTop, breadcrumbs, searchForm, tableOfContents } from './navigation';
import { audio, embed, hotspot, imageCompare, map } from './embeds';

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
export type { CardProps, ColumnsProps, SectionProps } from './structure';
export type {
  BadgeProps,
  BlockquoteProps,
  CodeBlockProps,
  IconListItem,
  IconListProps,
  ImageBoxProps,
  PriceListItem,
  PriceListProps,
  ReadMoreProps,
  StarRatingProps,
  StatItem,
  StatsProps,
  StepItem,
  StepsProps,
  TableProps,
  TableRow,
  TeamLink,
  TeamMemberProps,
  TimelineItem,
  TimelineProps,
  TooltipTextProps,
} from './content';
export type {
  AnimatedHeadlineProps,
  CallToActionProps,
  CountdownProps,
  FlipBoxProps,
  LogoItem,
  LogoStripProps,
  MarqueeItem,
  MarqueeProps,
  NewsletterProps,
  PriceFeature,
  PriceTableProps,
  ShareButtonsProps,
  ShareNetwork,
} from './marketing';
export type { FaqItem, FaqProps, ToggleItem, ToggleProps } from './disclosure';
export type { ModalProps, OffCanvasProps } from './overlay';
export type {
  AnchorProps,
  BackToTopProps,
  BreadcrumbItem,
  BreadcrumbsProps,
  SearchFormProps,
  TableOfContentsProps,
  TocEntry,
} from './navigation';
export type { AudioProps, EmbedProps, HotspotPoint, HotspotProps, ImageCompareProps, MapProps } from './embeds';

export {
  accordion,
  alert,
  anchor,
  animatedHeadline,
  audio,
  backToTop,
  badge,
  blockquote,
  breadcrumbs,
  button,
  callToAction,
  card,
  carousel,
  codeBlock,
  columns,
  container,
  countdown,
  counter,
  divider,
  embed,
  faq,
  flipBox,
  form,
  gallery,
  grid,
  heading,
  hotspot,
  html,
  icon,
  iconBox,
  iconList,
  image,
  imageBox,
  imageCompare,
  logoStrip,
  map,
  marquee,
  modal,
  navMenu,
  newsletter,
  offCanvas,
  priceList,
  priceTable,
  progress,
  readMore,
  searchForm,
  section,
  shareButtons,
  socialIcons,
  spacer,
  starRating,
  stats,
  steps,
  table,
  tableOfContents,
  tabs,
  teamMember,
  testimonial,
  text,
  timeline,
  toggle,
  tooltipText,
  video,
};

/**
 * The palette categories the built-in widgets use beyond the ones every config
 * starts with (`layout`, `basic`, `media`, `interactive`, `custom`). Pass them
 * to `defineLoom({ categories: builtinCategories })` to give the groups their
 * titles; without them the editor still groups the widgets, under the bare ids.
 */
export const builtinCategories: WidgetCategory[] = [
  { id: 'content', title: 'Content' },
  { id: 'marketing', title: 'Marketing' },
  { id: 'navigation', title: 'Navigation' },
];

/** Every built-in widget, in palette order. Pass to `defineLoom({ widgets: [...builtinWidgets, ...yours] })`. */
export const builtinWidgets: WidgetDefinition<any, any>[] = [
  // layout
  section,
  container,
  columns,
  grid,
  spacer,
  // basic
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
  // content
  card,
  iconList,
  imageBox,
  blockquote,
  badge,
  stats,
  steps,
  timeline,
  teamMember,
  starRating,
  table,
  codeBlock,
  readMore,
  tooltipText,
  // media
  video,
  gallery,
  carousel,
  audio,
  map,
  embed,
  hotspot,
  imageCompare,
  // interactive
  tabs,
  accordion,
  toggle,
  faq,
  modal,
  offCanvas,
  counter,
  form,
  navMenu,
  // marketing
  callToAction,
  priceTable,
  priceList,
  flipBox,
  countdown,
  animatedHeadline,
  logoStrip,
  marquee,
  newsletter,
  shareButtons,
  // navigation
  tableOfContents,
  breadcrumbs,
  searchForm,
  backToTop,
  anchor,
];

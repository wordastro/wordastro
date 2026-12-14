// Block icons: definitions name a Lucide icon (`icon: "pilcrow"`); unknown names fall back to a box.
import {
  Bookmark,
  CircleQuestionMark,
  CodeXml,
  Group,
  Heading,
  Image,
  List,
  Menu,
  Pilcrow,
  Quote,
} from "@wa/icons/svelte"
import type { Component } from "svelte"

const ICONS: Record<string, Component> = {
  pilcrow: Pilcrow,
  heading: Heading,
  list: List,
  quote: Quote,
  image: Image,
  menu: Menu,
  group: Group,
  cover: Bookmark,
  "code-xml": CodeXml,
  "circle-help": CircleQuestionMark,
  component: Bookmark,
}

export const blockIcon = (name: string | undefined): Component =>
  ICONS[name ?? ""] ?? CircleQuestionMark

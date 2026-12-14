// Block icons: definitions name a Lucide icon (`icon: "pilcrow"`); unknown names fall back to a box.
import {
  CircleQuestionMark,
  CodeXml,
  Group,
  Heading,
  Image,
  List,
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
  group: Group,
  "code-xml": CodeXml,
  "circle-help": CircleQuestionMark,
}

export const blockIcon = (name: string | undefined): Component =>
  ICONS[name ?? ""] ?? CircleQuestionMark

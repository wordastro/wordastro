// CSS properties allowed in arbitrary property classes (`[mix-blend-mode:multiply]`, docs/08 §3).
// Anything that loads resources, runs code or rewrites content (behavior, -moz-binding, content,
// src, cursor, filter, mask, list-style-image) is deliberately absent.
const PROPERTIES = `
  display position top right bottom left inset inset-inline inset-block inset-inline-start
  inset-inline-end z-index float clear isolation overflow overflow-x overflow-y box-sizing
  visibility contain container-type width min-width max-width height min-height max-height
  inline-size min-inline-size max-inline-size block-size min-block-size max-block-size
  aspect-ratio object-fit object-position

  margin margin-top margin-right margin-bottom margin-left margin-inline margin-block
  margin-inline-start margin-inline-end padding padding-top padding-right padding-bottom
  padding-left padding-inline padding-block padding-inline-start padding-inline-end

  flex flex-direction flex-wrap flex-grow flex-shrink flex-basis order gap row-gap column-gap
  justify-content justify-items justify-self align-content align-items align-self place-content
  place-items place-self grid-template-columns grid-template-rows grid-column grid-row
  grid-auto-flow grid-auto-columns grid-auto-rows columns column-count column-width

  color font-size font-weight font-style line-height letter-spacing text-align
  text-decoration-line text-decoration-color text-decoration-style text-decoration-thickness
  text-underline-offset text-transform text-indent text-wrap text-overflow white-space word-break
  overflow-wrap hyphens vertical-align writing-mode font-variant-numeric font-feature-settings
  tab-size

  background-color background-image background-size background-position background-repeat
  background-attachment background-clip background-origin background-blend-mode opacity
  mix-blend-mode box-shadow border border-width border-style border-color border-radius
  border-top border-right border-bottom border-left border-inline border-block
  border-start-start-radius border-start-end-radius border-end-start-radius border-end-end-radius
  outline outline-width outline-style outline-color outline-offset accent-color caret-color fill
  stroke stroke-width scroll-margin scroll-padding scroll-behavior scroll-snap-type
  scroll-snap-align

  transform transform-origin translate rotate scale perspective transition-property
  transition-duration transition-timing-function transition-delay will-change
  backface-visibility pointer-events user-select touch-action
`

export const ALLOWED_PROPERTIES: ReadonlySet<string> = new Set(PROPERTIES.trim().split(/\s+/))

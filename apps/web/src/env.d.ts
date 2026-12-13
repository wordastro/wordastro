declare namespace App {
  interface Locals {
    /** Cache tags of the rendered page; the middleware stores the page under them. */
    waCacheTags?: string[]
  }
}

// Scaffolding: a section header or a block of code that the repository
// holds, offered as a ghost block at the end of the draft. The person
// accepts it with one key, and it goes in as one change.

import { insertionFor, missingParts, type Parts } from './brief'
import type { Topic } from './types'

export type Offer = { topicId: string; parts: Parts }

// Gives the offer for `topic` in `doc`, or undefined when the draft holds
// all parts of it already.
export const offerFor = (topic: Topic | undefined, doc: string): Offer | undefined => {
  if (topic === undefined) return undefined
  const parts = missingParts(topic, doc)
  return parts.heading === undefined && parts.code === undefined ? undefined : { topicId: topic.id, parts }
}

// Gives the text that the accept key adds at the end of `doc`.
export const offerText = (offer: Offer, doc: string): string => insertionFor(doc, offer.parts)

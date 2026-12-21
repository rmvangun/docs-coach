// Questions: the coach asks one at a time. The question of a topic stays
// until the topic is covered or the person skips the question. The state
// comes from the coverage, so deleting a sentence never drops a question.

import type { Brief, Question, Topic, TopicStatus } from './types'

const isTemplated = (brief: Brief): boolean => (brief.template?.headings.length ?? 0) > 0

// The question of a topic. A topic that the draft covers in part gets a
// question about the part that the draft lacks, because the draft already
// answers the first question of the topic. `detail` names that part.
export const questionFor = (topic: Topic, status?: TopicStatus): Question => {
  const first = topic.ask ?? `What does the reader need to know about ${topic.title}?`
  const more =
    status?.detail === undefined || status.detail === ''
      ? `What more does the reader need to know about ${topic.title}?`
      : `${topic.title}: what can you tell the reader about the part that the doc lacks? ${status.detail}`
  return { id: topic.id, topicId: topic.id, text: status?.state === 'partly' ? more : first, state: 'open' }
}

// Gives the question to show now, or undefined when none is left.
// Required topics come before suggested ones, each in the order of the
// brief. When the brief has a template, all topics follow the order of the
// template instead. A topic that the person skipped, a topic that the
// draft covers or covers in part, and a topic that the check flagged (the
// person did answer it) have no question. The coverage column still names
// what a partly covered topic lacks. `skippedQuestions` holds the ids that the person
// skipped. When `isRework` is true, the doc had text before the coach began,
// and the person has not answered a question about it: a topic that the doc
// covers in part keeps its question. `near` holds the ids of the topics
// that the section of the caret covers in part. When the caller gives it,
// the question is about the paragraph that the person can write next at
// the caret: first a partly covered topic of that section, then a topic
// that the doc lacks, then a partly covered topic of another section.
export const nextQuestion = (
  brief: Brief,
  statuses: TopicStatus[],
  skippedQuestions: string[],
  isRework = false,
  near?: string[],
): Question | undefined => {
  const byLevel = isTemplated(brief)
    ? brief.topics
    : [...brief.topics.filter(t => t.level === 'required'), ...brief.topics.filter(t => t.level !== 'required')]
  const stateOf = (topic: Topic): string | undefined => statuses.find(one => one.id === topic.id)?.state
  const rank = (topic: Topic): number => (stateOf(topic) !== 'partly' ? 1 : near?.includes(topic.id) ? 0 : 2)
  const order = near === undefined ? byLevel : [0, 1, 2].flatMap(n => byLevel.filter(topic => rank(topic) === n))
  for (const topic of order) {
    const status = statuses.find(one => one.id === topic.id)
    if (status === undefined || status.skipped) continue
    if (status.state === 'covered' || status.state === 'check') continue
    if (status.state === 'partly' && !isRework) continue
    if (skippedQuestions.includes(topic.id)) continue
    return questionFor(topic, status)
  }
  return undefined
}

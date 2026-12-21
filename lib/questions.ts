// Questions: the coach asks one at a time. The question of a topic stays
// until the topic is covered or the person skips the question. The state
// comes from the coverage, so deleting a sentence never drops a question.

import type { Brief, Question, Topic, TopicStatus } from './types'

const isTemplated = (brief: Brief): boolean => (brief.template?.headings.length ?? 0) > 0

export const questionFor = (topic: Topic): Question => ({
  id: topic.id,
  topicId: topic.id,
  text: topic.ask ?? `What does the reader need to know about ${topic.title}?`,
  state: 'open',
})

// Gives the question to show now, or undefined when none is left.
// Required topics come before suggested ones, each in the order of the
// brief. When the brief has a template, all topics follow the order of the
// template instead. A topic that the person skipped, a topic that the
// draft covers or covers in part, and a topic that the check flagged (the
// person did answer it) have no question. The coverage column still names
// what a partly covered topic lacks. `skippedQuestions` holds the ids that the person
// skipped. When `isRework` is true, the doc had text before the coach began,
// and the person has not answered a question about it: a topic that the doc
// covers in part keeps its question.
export const nextQuestion = (
  brief: Brief,
  statuses: TopicStatus[],
  skippedQuestions: string[],
  isRework = false,
): Question | undefined => {
  const order = isTemplated(brief)
    ? brief.topics
    : [...brief.topics.filter(t => t.level === 'required'), ...brief.topics.filter(t => t.level !== 'required')]
  for (const topic of order) {
    const status = statuses.find(one => one.id === topic.id)
    if (status === undefined || status.skipped) continue
    if (status.state === 'covered' || status.state === 'check') continue
    if (status.state === 'partly' && !isRework) continue
    if (skippedQuestions.includes(topic.id)) continue
    return questionFor(topic)
  }
  return undefined
}

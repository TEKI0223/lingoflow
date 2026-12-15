import { WritingTopicView } from '@/components/writing/writing-topic-view';

/** One writing topic: its title, overview and the selected version (?v=number). */
export default async function WritingTopicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-6">
      <WritingTopicView topicId={id} />
    </div>
  );
}

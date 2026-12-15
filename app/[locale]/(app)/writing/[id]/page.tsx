import { WritingTopicView } from '@/components/writing/writing-topic-view';

/** One writing topic: its title, overview and versions. */
export default async function WritingTopicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <WritingTopicView topicId={id} />
    </div>
  );
}

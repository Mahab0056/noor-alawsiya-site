import { Icon } from './Icon';
import { LESSON_KIND_LABEL } from '@/lib/course-rules';
import type { Lesson } from '@/lib/courses';
import { ar } from '@/lib/data';
import { youtubeEmbedUrl } from '@/lib/youtube';

/** One lesson as a student sees it. The admin's lesson list shows the same view as a preview. */
export function LessonView({ lesson, n }: { lesson: Lesson; n: number }) {
  return (
    <article className="lesson">
      <div className="lh">
        <span className="qn">{ar(n)}</span>
        <h2>{lesson.title}</h2>
        <span className="tag">{LESSON_KIND_LABEL[lesson.kind]}</span>
      </div>
      {lesson.kind === 'video' && lesson.videoId ? (
        <div className="vid">
          <iframe
            src={youtubeEmbedUrl(lesson.videoId)}
            title={lesson.title}
            loading="lazy"
            allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
      ) : null}
      {lesson.body
        ? lesson.body
            .split(/\n{2,}/)
            .filter((p) => p.trim())
            .map((p, i) => (
              <p className="lbody" key={i}>
                {p}
              </p>
            ))
        : null}
      {lesson.kind === 'pdf' && lesson.mediaUrl ? (
        <p>
          <a className="btn o sm" href={lesson.mediaUrl} target="_blank" rel="noopener noreferrer">
            <Icon name="file" size="s" />
            فتح ملف الدرس (PDF)
          </a>
        </p>
      ) : null}
    </article>
  );
}

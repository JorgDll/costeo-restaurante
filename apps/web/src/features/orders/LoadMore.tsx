import { Button, Notice } from "../../components";
import { describeError } from "../../lib/errors";
import type { PagedList } from "./usePagedList";

/** "Ver más" al pie de una lista paginada en el servidor, con su error. */
export function LoadMore<T>({ list, what }: { list: PagedList<T>; what: string }) {
  if (!list.items) return null;
  return (
    <>
      {list.moreError != null && (
        <Notice tone="bad" role="alert" title={`No pudimos cargar más ${what}`}>
          {describeError(list.moreError)}
        </Notice>
      )}
      {list.hasMore && (
        <div className="load-more">
          <span className="form-note">
            {list.items.length} de {list.total}
          </span>
          <Button variant="secondary" loading={list.loadingMore} onClick={list.loadMore}>
            Ver más {what}
          </Button>
        </div>
      )}
    </>
  );
}

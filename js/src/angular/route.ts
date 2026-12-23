export type AngularSnapshotLike = {
  routeConfig: { path?: string } | null
  firstChild: AngularSnapshotLike | null
}

export const angularRoute = (root: AngularSnapshotLike) => {
  const paths: string[] = []
  for (
    let snapshot: AngularSnapshotLike | null = root;
    snapshot;
    snapshot = snapshot.firstChild
  ) {
    const path = snapshot.routeConfig?.path
    if (path) paths.push(path)
  }
  return `/${paths.join('/')}`
}

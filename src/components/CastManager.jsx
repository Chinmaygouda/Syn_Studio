import { useMemo, useRef } from 'react';
import { AlertTriangle, Clock, Pencil, Trash2, User, Users } from 'lucide-react';
import {
  formatTimeDisplay,
  sortCastChronologically,
  sortScenesChronologically,
} from '../utils/timeUtils';
import { CastForm } from './CastForm';

/**
 * Cast & Talent manager: handles inline CastForm (Add/Edit) and displays talent sorted
 * independently by callTime with clean scene pill resolution.
 */
export function CastManager({
  cast = [],
  scenes = [],
  editingCastId = null,
  scheduleErrors = {},
  timeFormat = '12h',
  resetSignal = 0,
  onAddCast,
  onUpdateCast,
  onStartEditCast,
  onCancelEditCast,
  onDeleteCast,
}) {
  const formAnchorRef = useRef(null);

  const sortedCast = useMemo(() => sortCastChronologically(cast), [cast]);

  const { sceneById, sceneOrderIndex } = useMemo(() => {
    const orderedScenes = sortScenesChronologically(scenes);
    const byId = new Map();
    const orderIdx = new Map();
    orderedScenes.forEach((sc, idx) => {
      byId.set(sc.id, sc);
      orderIdx.set(sc.id, idx);
    });
    return { sceneById: byId, sceneOrderIndex: orderIdx };
  }, [scenes]);

  const editingCast = useMemo(
    () => cast.find((member) => member.id === editingCastId) || null,
    [cast, editingCastId]
  );

  const handleSubmitCast = (payload) => {
    if (editingCast) {
      onUpdateCast?.(editingCast.id, payload);
    } else {
      onAddCast?.(payload);
    }
  };

  const handleEditClick = (castId) => {
    onStartEditCast?.(castId);
    formAnchorRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  };

  const resolveAssignedScenes = (member) => {
    const ids = Array.isArray(member.sceneIds) ? member.sceneIds : [];
    return ids
      .map((id) => sceneById.get(id))
      .filter(Boolean)
      .sort((a, b) => (sceneOrderIndex.get(a.id) ?? 0) - (sceneOrderIndex.get(b.id) ?? 0));
  };

  const castErrorMessages = [
    scheduleErrors.editingCast,
    scheduleErrors.invalidCast,
  ].filter(Boolean);

  return (
    <section
      id="section-cast-talent"
      aria-labelledby="cast-talent-heading"
      className="neo-card p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b-2 border-[#202720]">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="neo-badge">Section 3 · Optional</span>
            <span className="neo-badge">
              {cast.length} {cast.length === 1 ? 'cast member' : 'cast members'}
            </span>
          </div>
          <h2
            id="cast-talent-heading"
            className="font-display text-xl sm:text-2xl font-bold text-[#202720]"
          >
            Cast &amp; Talent
          </h2>
          <p className="text-sm text-[#4c574f] mt-1">
            Sorted automatically by individual call time—independent from scene order.
          </p>
        </div>
      </div>

      {castErrorMessages.length > 0 && (
        <div className="neo-card-danger p-4 space-y-1" role="alert">
          {castErrorMessages.map((msg) => (
            <p key={msg} className="text-sm font-bold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{msg}</span>
            </p>
          ))}
        </div>
      )}

      <div ref={formAnchorRef}>
        <CastForm
          scenes={scenes}
          editingCast={editingCast}
          resetSignal={resetSignal}
          onSubmitCast={handleSubmitCast}
          onCancelEdit={onCancelEditCast}
        />
      </div>

      {sortedCast.length === 0 ? (
        <div className="p-6 bg-[#f6f3e9] border-2 border-dashed border-[#202720] text-center space-y-2">
          <Users className="w-7 h-7 mx-auto text-[#59645d]" aria-hidden="true" />
          <p className="font-display font-bold text-base text-[#202720]">
            No cast members added yet
          </p>
          <p className="text-sm text-[#4c574f] max-w-md mx-auto">
            Cast is optional. Add actors and individual reporting times above, or generate a
            scene-only call sheet first.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden md:block border-2 border-[#202720] overflow-x-auto bg-[#fffdf5]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#efe9d6] border-b-2 border-[#202720] text-sm">
                  <th className="py-2.5 px-3.5 font-display font-bold">Actor Name</th>
                  <th className="py-2.5 px-3.5 font-display font-bold">Character</th>
                  <th className="py-2.5 px-3.5 font-display font-bold">
                    Individual Call Time
                  </th>
                  <th className="py-2.5 px-3.5 font-display font-bold">Assigned Scenes</th>
                  <th className="py-2.5 px-3.5 font-display font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedCast.map((member) => {
                  const assignedScenes = resolveAssignedScenes(member);
                  const isBeingEdited = member.id === editingCastId;
                  return (
                    <tr
                      key={member.id}
                      className={`border-b border-[#d5d9d0] last:border-b-0 ${
                        isBeingEdited ? 'bg-[#fff1bf]' : 'bg-[#fffdf5]'
                      }`}
                    >
                      <td className="py-3 px-3.5 align-top font-display font-bold text-sm text-[#202720] break-words">
                        {member.actorName}
                      </td>
                      <td className="py-3 px-3.5 align-top text-sm text-[#4c574f] break-words">
                        {member.characterName}
                      </td>
                      <td className="py-3 px-3.5 align-top whitespace-nowrap">
                        <span className="neo-badge neo-badge-cream">
                          {formatTimeDisplay(member.callTime, timeFormat) || member.callTime}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 align-top">
                        {assignedScenes.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {assignedScenes.map((sc) => (
                              <span
                                key={sc.id}
                                className="neo-badge text-xs"
                                title={`Scene ${sc.sceneNumber} (${formatTimeDisplay(sc.scheduledTime, timeFormat)})`}
                              >
                                Sc. {sc.sceneNumber}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-[#59645d]">Unassigned</span>
                        )}
                      </td>
                      <td className="py-3 px-3.5 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleEditClick(member.id)}
                            className="neo-btn neo-btn-paper neo-btn-sm"
                            aria-label={`Edit ${member.actorName}`}
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCast?.(member)}
                            className="neo-btn neo-btn-danger neo-btn-sm"
                            aria-label={`Delete ${member.actorName}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden space-y-3">
            {sortedCast.map((member) => {
              const assignedScenes = resolveAssignedScenes(member);
              const isBeingEdited = member.id === editingCastId;
              return (
                <article
                  key={member.id}
                  className={`p-4 border-2 border-[#202720] neo-shadow-sm space-y-2.5 ${
                    isBeingEdited ? 'bg-[#fff1bf]' : 'bg-[#fffdf5]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display font-bold text-base text-[#202720] flex items-center gap-1.5 break-words">
                        <User className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{member.actorName}</span>
                      </div>
                      <p className="text-sm text-[#4c574f] break-words">
                        as {member.characterName}
                      </p>
                    </div>
                    <span className="neo-badge neo-badge-cream shrink-0">
                      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {formatTimeDisplay(member.callTime, timeFormat) || member.callTime}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-[#d5d9d0]">
                    <p className="text-xs font-bold text-[#59645d] mb-1.5">Assigned Scenes</p>
                    {assignedScenes.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {assignedScenes.map((sc) => (
                          <span key={sc.id} className="neo-badge text-xs">
                            Sc. {sc.sceneNumber}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-[#59645d]">Unassigned</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleEditClick(member.id)}
                      className="neo-btn neo-btn-paper neo-btn-sm"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCast?.(member)}
                      className="neo-btn neo-btn-danger neo-btn-sm"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

export default CastManager;

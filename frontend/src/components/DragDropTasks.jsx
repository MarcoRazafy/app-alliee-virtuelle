import { useEffect, useRef } from 'react';
import { DndProvider, useDrag, useDrop } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { deadlineInfo, formatDeadlineDate } from '../utils/deadlineBadge';
import { IconCheck, IconGrip, IconPlus, IconX } from './icons';

const ITEM_TYPE = 'TASK';
const OPEN_DELAY_MS = 250;

const PRIORITY_DOT_CLASS = {
  URGENT: 'priority-dot--urgent',
  HAUTE: 'priority-dot--haute',
  NORMALE: 'priority-dot--normale',
  FAIBLE: 'priority-dot--faible',
};

function IconClock() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
      <path d="M12 7.5V12l3 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconInbox() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M22 12h-6l-2 3h-4l-2-3H2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d="M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function RequestControl({ task, requestState, onRequest }) {
  if (requestState?.status === 'PENDING') {
    return <span className="task-request-chip task-request-chip--pending">En attente</span>;
  }
  if (requestState?.status === 'REJECTED') {
    return (
      <span className="task-request-actions">
        <span
          className="task-request-chip task-request-chip--rejected"
          title={requestState.admin_note ? `Motif : ${requestState.admin_note}` : 'Demande refusée'}
        >
          Refusée
        </span>
        <button type="button" className="task-request-btn" onClick={() => onRequest(task)}>
          Redemander
        </button>
      </span>
    );
  }
  return (
    <button type="button" className="task-request-btn" onClick={() => onRequest(task)}>
      Demander
    </button>
  );
}

function DraggableTask({
  task,
  index,
  column,
  marker,
  note,
  removeLabel,
  moveTask,
  onToggleTask,
  onOpenTask,
  disabled,
  requestable,
  requestState,
  onRequest,
}) {
  const ref = useRef(null);
  const openTimer = useRef(null);

  useEffect(() => () => clearTimeout(openTimer.current), []);

  const [, drop] = useDrop({
    accept: ITEM_TYPE,
    hover(item) {
      if (disabled || item.column !== column || item.index === index) return;
      moveTask(item.column, item.index, column, index);
      item.index = index;
    },
  });

  const [{ isDragging }, drag] = useDrag({
    type: ITEM_TYPE,
    item: { id: task.id, index, column },
    canDrag: () => !disabled,
    collect: (monitor) => ({ isDragging: monitor.isDragging() }),
  });

  drag(drop(ref));

  const locked = disabled && !requestable;
  const dl = deadlineInfo(task.deadline);
  const taskPath = [task.space_name, task.folder_name, task.list_name].filter(Boolean).join(' › ');
  const isAvailable = column === 'available';

  const canToggle = !disabled && typeof onToggleTask === 'function';
  const toggleHint = isAvailable ? 'Double-cliquez pour ajouter' : 'Double-cliquez pour retirer';

  function handleOpenClick(event) {
    clearTimeout(openTimer.current);
    if (event.detail > 1) return;
    if (!canToggle) {
      onOpenTask(task);
      return;
    }
    openTimer.current = setTimeout(() => onOpenTask(task), OPEN_DELAY_MS);
  }

  function handleOpenKeyDown(event) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    onOpenTask(task);
  }

  return (
    <div
      ref={ref}
      className={`dd-row${isAvailable ? ' dd-row--available' : ''}${note ? ' dd-row--noted' : ''}${
        isDragging ? ' dd-row--dragging' : ''
      }${locked ? ' dd-row--locked' : ''}`}
      onDoubleClick={(event) => {
        if (!canToggle) return;
        if (event.target.closest('button')) return;
        onToggleTask(column, index);
      }}
      title={canToggle ? toggleHint : undefined}
    >
      {!disabled && (
        <span className="dd-grip" aria-hidden="true">
          <IconGrip />
        </span>
      )}
      {marker === 'check' && (
        <span className="dd-mark dd-mark--done" aria-hidden="true">
          <IconCheck />
        </span>
      )}
      {typeof marker === 'number' && (
        <span className="dd-mark dd-mark--num" aria-hidden="true">
          {marker}
        </span>
      )}
      <span className={`priority-dot ${PRIORITY_DOT_CLASS[task.priority] || 'priority-dot--normale'}`} />
      <span className="dd-main">
        {onOpenTask ? (
          <span
            className="dd-title dd-title--link"
            role="link"
            tabIndex={0}
            title="Cliquez pour ouvrir la tâche"
            onClick={handleOpenClick}
            onKeyDown={handleOpenKeyDown}
          >
            {task.title}
          </span>
        ) : (
          <span className="dd-title">{task.title}</span>
        )}
        {(note || taskPath) && (
          <span className="dd-path" title={taskPath || undefined}>
            {note && <span className="dd-note">{note}</span>}
            {taskPath}
          </span>
        )}
      </span>
      <span className="dd-meta">
        {dl && (
          <span className={`dd-deadline dd-deadline--${dl.urgency}`} title={`Échéance : ${formatDeadlineDate(dl.date)}`}>
            <IconClock />
            {dl.label}
          </span>
        )}
        {requestable ? (
          <RequestControl task={task} requestState={requestState} onRequest={onRequest} />
        ) : (
          task.priority && <span className="dd-priority">{task.priority}</span>
        )}
      </span>
      {canToggle && (
        <button
          type="button"
          className={`dd-toggle dd-toggle--${isAvailable ? 'add' : 'remove'}`}
          aria-label={isAvailable ? `Ajouter « ${task.title} »` : `Retirer « ${task.title} »${removeLabel ? ` ${removeLabel}` : ''}`}
          title={isAvailable ? 'Ajouter' : `Retirer${removeLabel ? ` ${removeLabel}` : ''}`}
          onClick={() => onToggleTask(column, index)}
        >
          {isAvailable ? <IconPlus /> : <IconX />}
        </button>
      )}
    </div>
  );
}

function useColumnDrop({ column, tasks, moveTask, disabled }) {
  const ref = useRef(null);
  const [{ isOver }, drop] = useDrop({
    accept: ITEM_TYPE,
    drop(item) {
      if (disabled) return;
      if (item.column !== column) {
        moveTask(item.column, item.index, column, tasks.length);
        item.column = column;
        item.index = tasks.length;
      }
    },
    collect: (monitor) => ({ isOver: monitor.isOver() }),
  });
  drop(ref);
  return [ref, isOver && !disabled];
}

function countLabel(shown, total) {
  return total != null && total !== shown ? `${shown} / ${total}` : shown;
}

/**
 * Deux listes reliées : la liste du jour (grande carte à gauche) et les autres tâches
 * (colonne à droite). On passe une tâche de l'une à l'autre avec le bouton + / ×,
 * un double-clic ou le glisser-déposer ; on réordonne la liste du jour en glissant.
 */
function DragDropTasks(props) {
  return (
    <DndProvider backend={HTML5Backend}>
      <TaskBoard {...props} />
    </DndProvider>
  );
}

function TaskBoard({
  availableTasks,
  selectedTasks,
  onUpdate,
  validated,
  requestsByTaskId,
  onRequestTask,
  onOpenTask,
  availableTitle = 'Tâches disponibles',
  availableHint = 'Bouton +, glisser vers la liste ou double-clic.',
  selectedTitle = "Mes tâches aujourd'hui",
  selectedLabel = 'To do',
  selectedHeader = null,
  selectedEmptyLabel = 'Glissez des tâches ici, ou double-cliquez dessus.',
  availableEmptyLabel = 'Aucune tâche disponible.',
  selectedMarker = 'number',
  removeLabel = '',
  noteFor,
  selectedTotal,
  availableTotal,
}) {
  function toggleTaskColumn(fromColumn, fromIndex) {
    if (validated) return;
    const toColumn = fromColumn === 'available' ? 'selected' : 'available';
    const destLength = toColumn === 'available' ? availableTasks.length : selectedTasks.length;
    moveTask(fromColumn, fromIndex, toColumn, destLength);
  }

  function moveTask(fromColumn, fromIndex, toColumn, toIndex) {
    if (validated) return;

    const available = [...availableTasks];
    const selected = [...selectedTasks];

    const sourceList = fromColumn === 'available' ? available : selected;
    const [moved] = sourceList.splice(fromIndex, 1);

    const destList = toColumn === 'available' ? available : selected;
    destList.splice(toIndex, 0, moved);

    onUpdate({ available, selected });
  }

  const [selectedRef, selectedOver] = useColumnDrop({ column: 'selected', tasks: selectedTasks, moveTask, disabled: validated });
  const [availableRef, availableOver] = useColumnDrop({ column: 'available', tasks: availableTasks, moveTask, disabled: validated });

  function renderTask(task, index, column) {
    const marker =
      column === 'selected' ? (selectedMarker === 'check' ? 'check' : selectedMarker === 'number' ? index + 1 : null) : null;
    return (
      <DraggableTask
        key={task.id}
        task={task}
        index={index}
        column={column}
        marker={marker}
        note={column === 'available' && noteFor ? noteFor(task) : null}
        removeLabel={removeLabel}
        moveTask={moveTask}
        onToggleTask={toggleTaskColumn}
        onOpenTask={onOpenTask}
        disabled={validated}
        requestable={column === 'available' && validated && !!onRequestTask}
        requestState={requestsByTaskId?.[task.id]}
        onRequest={onRequestTask}
      />
    );
  }

  return (
    <div className="dd-grid">
      <section className="dd-today" aria-label={selectedTitle}>
        {selectedHeader}
        <div className="dd-list-head">
          <span className="dd-list-label">{selectedLabel}</span>
          <span className="dd-count">{countLabel(selectedTasks.length, selectedTotal)}</span>
        </div>
        <div ref={selectedRef} className={`dd-drop${selectedOver ? ' dd-drop--over' : ''}`}>
          {selectedTasks.length === 0 && <div className="dd-empty">{selectedEmptyLabel}</div>}
          {selectedTasks.map((task, index) => renderTask(task, index, 'selected'))}
        </div>
      </section>

      <aside className="dd-inbox" aria-label={availableTitle}>
        <div className="dd-inbox-head">
          <h3 className="dd-inbox-title">
            <IconInbox />
            {availableTitle}
          </h3>
          <span className="dd-count">{countLabel(availableTasks.length, availableTotal)}</span>
        </div>
        {!validated && <p className="dd-inbox-hint">{availableHint}</p>}
        <div ref={availableRef} className={`dd-inbox-list${availableOver ? ' dd-drop--over' : ''}`}>
          {availableTasks.length === 0 && <div className="dd-empty">{availableEmptyLabel}</div>}
          {availableTasks.map((task, index) => renderTask(task, index, 'available'))}
        </div>
      </aside>
    </div>
  );
}

export default DragDropTasks;

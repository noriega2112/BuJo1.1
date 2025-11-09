import React, { useEffect, useLayoutEffect, useState, useRef, useMemo, useCallback } from 'react';
import { PencilPage, SearchIcon } from '../../../Components/icons';
import { FloatingMenu } from './components/FloatingMenu';
import { useDailyJournalNotes } from '../../../Services/Journal/hooks';
import { BulletIcon } from './components/BulletIcon';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createJournal, editJournal } from '../../../Services/Journal';
import { todayDate, useGlobalValues } from '../../../Stores/GlobalValues';
import { EditNoteModal } from './modals/EditNoteModal';
import { ProjectModal } from './modals/ProjectModal';
import { migrateNote } from '../../../Services/Journal/api';
import { DynamicFloatingMenu } from './components/DynamicFloatingMenu';
import { toast } from 'react-toastify';

// Constants
const FLOATING_MENU_OFFSET_Y = -165;
const DEFAULT_CONTEXT_STREAM = '0';
const DEBOUNCE_DELAY = 500;

function debounce(func, delay) {
  let timeoutId;

  return function (...args) {
    clearTimeout(timeoutId);

    timeoutId = setTimeout(() => {
      func(...args);
    }, delay);
  };
}

// Helper function to build a new note object
const buildNewNote = ({ selectedDate, selectedUserId, selectedProject, extraFields = {} }) => {
  const newNote = {
    date_created: selectedDate ?? todayDate,
    user_id: selectedUserId,
    ...extraFields,
  };

  if (selectedProject) {
    newNote.project_stream = selectedProject;
  }

  return newNote;
};

export const InputArea = ({ value, handleInput, note, index, ...props }) => {
  const [localValue, setLocalValue] = useState('');
  useEffect(() => {
    setLocalValue(note.text_stream);
  }, [note.text_stream]);

  return (
    <textarea
      {...props}
      type="text"
      className="border-none outline-none border-gray-300 p-1 leading-6 whitespace-pre-wrap h-14 md:h-8"
      style={{
        resize: 'none',
      }}
      placeholder="Type your note here..."
      value={localValue ?? ''}
      onChange={(e) => setLocalValue(e.target.value)}
      onKeyDown={(e) => handleInput(e, note, index, localValue)}
    />
  );
};

const NoteWithAnnotations = () => {
  const [showPrimaryFloatingMenu, setShowPrimaryFloatingMenu] = useState(false);
  const [showSecondaryFloatingMenu, setShowSecondaryFloatingMenu] = useState(false);
  const [showProjectModal, setShowProjectModal] = useState(false);
  const newNoteRef = useRef(null);

  const [floatingMenuPosition, setFloatingMenuPosition] = useState({
    x: 0,
    y: 0,
  });
  const {
    selectedDate,
    selectedProject,
    selectedUserId,
    actions: { showSearch },
  } = useGlobalValues();

  const { notes } = useDailyJournalNotes(selectedDate);
  const [currentNote, setcurrentNote] = useState();
  const [showModal, setshowModal] = useState(false);
  const qClient = useQueryClient();

  // Optimized filter with useMemo
  const filteredNotesByProjectStream = useMemo(
    () => notes?.filter(
      (note) => note.project_stream === selectedProject && note.user_id === selectedUserId
    ) || [],
    [notes, selectedProject, selectedUserId]
  );

  useLayoutEffect(() => {
    if (!newNoteRef.current) {
      const lastItem = filteredNotesByProjectStream.length;
      newNoteRef.current = document.getElementById(`input-ref-${lastItem}`);
      newNoteRef.current.focus();
    }
    return () => {};
  }, [filteredNotesByProjectStream]);

  const invalidateQueries = useCallback(() => {
    qClient.invalidateQueries({
      queryKey: ['journals'],
    });
    qClient.invalidateQueries({
      queryKey: ['journals', selectedDate],
    });
  }, [qClient, selectedDate]);

  const { mutate: createNote } = useMutation({
    mutationFn: createJournal,
    onSuccess: () => {
      invalidateQueries();
    },
    onError: (error) => {
      console.error('Error creating note:', error);
      toast.error('Error al crear la nota. Por favor, intenta de nuevo.');
    },
  });

  const { mutate: editNote } = useMutation({
    mutationFn: editJournal,
    onSuccess: () => {
      invalidateQueries();
    },
    onError: (error) => {
      console.error('Error editing note:', error);
      toast.error('Error al editar la nota. Por favor, intenta de nuevo.');
    },
  });

  const { mutate: migrate } = useMutation({
    mutationFn: migrateNote,
    onSuccess: () => {
      invalidateQueries();
    },
    onError: (error) => {
      console.error('Error migrating note:', error);
      toast.error('Error al migrar la nota. Por favor, intenta de nuevo.');
    },
  });

  const handlePrimaryClick = ({ event, note }) => {
    setcurrentNote(note);
    const buttonPosition = event.target.getBoundingClientRect();
    setShowSecondaryFloatingMenu(false);
    setFloatingMenuPosition({ x: buttonPosition.x, y: buttonPosition.y + FLOATING_MENU_OFFSET_Y });
    setShowPrimaryFloatingMenu(true);
  };

  const handleSecondaryClick = ({ event, note }) => {
    setcurrentNote(note);
    const buttonPosition = event.target.getBoundingClientRect();
    setShowPrimaryFloatingMenu(false);
    setFloatingMenuPosition({ x: buttonPosition.x, y: buttonPosition.y + FLOATING_MENU_OFFSET_Y });
    setShowSecondaryFloatingMenu(true);
  };

  const closeMenu = () => {
    setShowPrimaryFloatingMenu(false);
    setShowSecondaryFloatingMenu(false);
    setFloatingMenuPosition({
      x: 0,
      y: 0,
    });
  };

  // Create debounced edit function
  const debouncedEdit = useMemo(
    () => debounce((noteId, text) => {
      editNote({
        id: noteId,
        text_stream: text,
      });
    }, DEBOUNCE_DELAY),
    [editNote]
  );

  const handleInput = useCallback((e, note, index, value) => {
    const newText = value?.trim();

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();

      // Validate that the note has content
      if (!newText || newText.length === 0) {
        toast.warning('La nota no puede estar vacía');
        return;
      }

      if (!note.id) {
        // Create new note
        const newNote = buildNewNote({
          selectedDate,
          selectedUserId,
          selectedProject,
          extraFields: { text_stream: newText },
        });
        createNote(newNote);
      } else {
        // Edit existing note
        debouncedEdit(note.id, newText);
      }

      // Focus next input
      const nextNoteIdx = index + 1;
      if (nextNoteIdx <= filteredNotesByProjectStream.length) {
        const nextInput = document.getElementById(`input-ref-${nextNoteIdx}`);
        if (nextInput) {
          nextInput.focus();
        }
      }
    }
  }, [selectedDate, selectedUserId, selectedProject, createNote, debouncedEdit, filteredNotesByProjectStream.length]);

  // Generic function to update note with icon
  const updateNoteWithIcon = useCallback((iconField, iconId, closeMenuCallback, iconRef = null) => {
    if (!currentNote?.id) {
      // Create new note with icon
      const newNote = buildNewNote({
        selectedDate,
        selectedUserId,
        selectedProject,
        extraFields: { [iconField]: iconId ?? DEFAULT_CONTEXT_STREAM },
      });
      createNote(newNote);
    } else {
      // Edit existing note
      editNote({
        id: currentNote.id,
        [iconField]: iconId ?? DEFAULT_CONTEXT_STREAM,
      });

      // Handle migration if needed
      if (iconRef?.state === 'migrated' && iconField === 'bullet_stream') {
        migrate({ noteId: currentNote.id });
      }
    }

    closeMenuCallback();
  }, [currentNote, selectedDate, selectedUserId, selectedProject, createNote, editNote, migrate]);

  const selectPrimaryIcon = useCallback((iconId, iconRef) => {
    updateNoteWithIcon('bullet_stream', iconId, () => setShowPrimaryFloatingMenu(false), iconRef);
  }, [updateNoteWithIcon]);

  const selectSecondaryIcon = useCallback((iconId) => {
    updateNoteWithIcon('context_stream', iconId, () => setShowSecondaryFloatingMenu(false));
  }, [updateNoteWithIcon]);

  return (
    <div className="flex flex-col w-full h-1/2 md:h-screen md:w-3/4 border-x">
      {/* <div className="hidden md:flex justify-between h-20 border"> */}
      <div className="fixed bottom-0 w-full z-50 bg-white md:relative flex justify-between h-14 md:h-20 border">
        <div
          className="cursor-pointer flex items-center"
          onClick={() => {
            setShowProjectModal(true);
          }}
        >
          <PencilPage styles={'h-6 md:h-10 my-auto ml-5 md:hidden'} />
        </div>
        <div className="flex gap-x-5">
          <div className="flex px-5 my-auto border-r h-fit"></div>

          <div
            onClick={() => {
              showSearch();
            }}
            className="flex px-5 my-auto border-l h-fit cursor-pointer"
          >
            <SearchIcon styles={'h-6 md:h-10 w-10 my-auto'} />
          </div>
        </div>
      </div>
      <div className="flex md:h-[85%] overflow-scroll">
        <div className="flex flex-col h-full w-full pt-1 border-r border-r-[#e5e7eb] relative">
          {selectedUserId &&
            selectedUserId.length > 0 &&
            [...(filteredNotesByProjectStream || []), {}]?.map((note, index) => {
              return (
                <div key={`note-detail-${index}`} className="flex w-full items-center">
                  <div className="w-[13%] md:w-[7%] h-full flex justify-center items-center border-r border-r-[#e5e7eb]">
                    <BulletIcon
                      refName={'ref_context'}
                      note={note}
                      selectedIconId={note.context_stream}
                      getIconName={(ref) => `${ref.name}`}
                      handleClick={handleSecondaryClick}
                      index={index}
                    />
                  </div>
                  <div className="w-[13%] md:w-[9%] h-full flex justify-center items-center border-r border-r-[#e5e7eb]">
                    <BulletIcon
                      refName={'ref_bullet'}
                      note={note}
                      selectedIconId={note.bullet_stream}
                      getIconName={(ref) => `${ref.ref}-${ref.state}-${ref.name}`}
                      handleClick={handlePrimaryClick}
                      index={index}
                    />
                  </div>
                  <div className="flex flex-col w-full pl-1">
                    <InputArea
                      handleInput={handleInput}
                      note={note}
                      index={index}
                      ref={newNoteRef}
                      id={`input-ref-${index}`}
                    />
                  </div>
                  {note.id && (
                    <div
                      className="cursor-pointer"
                      onClick={() => {
                        setcurrentNote(note);
                        setshowModal(true);
                      }}
                    >
                      <PencilPage styles={'h-7 my-auto'} />
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </div>
      {showPrimaryFloatingMenu && (
        <DynamicFloatingMenu
          floatingMenuPosition={floatingMenuPosition}
          closeMenu={closeMenu}
          selectIcon={selectPrimaryIcon}
          selectedIcon={currentNote?.selectedIconRef}
          refName={'ref_bullet'}
          getIconName={(ref) => `${ref.ref}-${ref.state}-${ref.name}`}
        />
      )}
      {showSecondaryFloatingMenu && (
        <FloatingMenu
          floatingMenuPosition={floatingMenuPosition}
          closeMenu={closeMenu}
          selectIcon={selectSecondaryIcon}
          refName={'ref_context'}
          getIconName={(ref) => `${ref.name}`}
        />
      )}
      {showModal && (
        <EditNoteModal
          currentNote={currentNote}
          isModalOpen={showModal}
          closeModal={() => {
            setcurrentNote(null);
            setshowModal(false);
          }}
        />
      )}
      {showProjectModal && (
        <ProjectModal
          isModalOpen={showProjectModal}
          closeModal={() => {
            setShowProjectModal(false);
          }}
        />
      )}
    </div>
  );
};

export default NoteWithAnnotations;

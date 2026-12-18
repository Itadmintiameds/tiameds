"use client";

import Loader from "@/app/(admin)/component/common/Loader";
import React, { useEffect, useState } from "react";
import { IoClose } from "react-icons/io5";
import { getSamples } from "../../../../../../services/sampleServices";
import { useLabs } from "@/context/LabContext";
import { HiBeaker, HiOutlineBeaker, HiPlus, HiChevronDown } from "react-icons/hi2";
import { Listbox } from "@headlessui/react";

interface Sample {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

interface SampleCollectProps {
  visitId: number;
  samples: string[];
  setSamples: (value: string[]) => void;
  handleVititSample: () => void;
  loading: boolean;
  setShowModal?: (value: boolean) => void;
  onClose?: () => void;
}

const SampleCollect: React.FC<SampleCollectProps> = ({
  samples,
  setSamples,
  handleVititSample,
  loading,
  onClose,
}) => {
  const { currentLab } = useLabs();

  const [allSamples, setAllSamples] = useState<Sample[]>([]);
  const [selectedSample, setSelectedSample] = useState<string>("");

  useEffect(() => {
    const fetchSamples = async () => {
      if (!currentLab?.id) {
        setAllSamples([]);
        return;
      }

      try {
        const data = await getSamples(currentLab.id);

        const normalized: Sample[] = data.map((sample) => ({
          ...sample,
          id: sample.id.toString(),
        }));

        setAllSamples(normalized);
      } catch (error) {
        setAllSamples([]);
      }
    };

    fetchSamples();
  }, [currentLab?.id]);

  const handleAddSample = () => {
    if (selectedSample && !samples.includes(selectedSample)) {
      setSamples([...samples, selectedSample]);
      setSelectedSample("");
    }
  };

  const handleDeleteSample = (index: number) => {
    setSamples(samples.filter((_, i) => i !== index));
  };

  const handleCancel = () => {
    setSamples([]);
    setSelectedSample("");

    if (onClose) {
      onClose();
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-8">
        <Loader
          type="progress"
          fullScreen={false}
          text="Loading sample types..."
        />
        <p className="mt-4 text-sm text-gray-500">
          Fetching available samples...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Add Sample Section */}
      <div className="bg-info-50 rounded-xl p-4">
        <h4 className="flex items-center gap-2 text-label-l3 font-medium text-pneutral-900 mb-3">
          <HiOutlineBeaker size={18} />
          Add Sample
        </h4>

        <div className="flex items-center gap-3">
            <div className="relative flex-1">
  <Listbox value={selectedSample} onChange={setSelectedSample}>
    <div className="relative">
      
      {/* Button */}
      <Listbox.Button className="
        w-full
        h-11
        rounded-full
        border
        border-pneutral-300
        bg-white
        pl-4
        pr-10
        text-left
        text-p2
        text-pneutral-900
        focus:outline-none
      ">
        {selectedSample || "Select Sample Type"}
      </Listbox.Button>

      {/* Icon */}
      <HiChevronDown
        size={20}
        className="
          absolute
          right-4
          top-1/2
          -translate-y-1/2
          text-pneutral-900
          pointer-events-none
        "
      />

      {/* Options */}
      <Listbox.Options className="
        absolute
        z-50
        max-h-60
        w-full
        overflow-auto
        rounded-xl
        bg-white
        border
        border-pneutral-200
        shadow-lg
      ">
        {allSamples.map((sample) => (
          <Listbox.Option
            key={sample.id}
            value={sample.name}
            className={({ active }) => `
              cursor-pointer
              px-4
              py-2
              text-sm
              ${active ? "bg-info-100" : ""}
            `}
          >
            {sample.name}
          </Listbox.Option>
        ))}
      </Listbox.Options>

    </div>
  </Listbox>
</div>
          

          <button
            onClick={handleAddSample}
            disabled={!selectedSample}
            className="
              h-11
              px-7
              rounded-full
              text-pneutral-50
              text-label-l3 
              font-medium
              flex
              items-center
              gap-2
              transition-all
              disabled:cursor-not-allowed
              bg-secondary-700
            "
          >
            <HiPlus size={16} strokeWidth={3} />
            Add
          </button>
        </div>
      </div>

      {/* Collected Samples */}
      <div className="bg-info-50 rounded-xl p-4">
        <div className="flex items-center justify-between mb-4">
          <h4 className="flex items-center gap-2 text-label-l3 font-medium text-pneutral-900">
            <HiBeaker size={20} />
            Collected Samples
          </h4>

          <span
            className="
              px-3
              py-1
              rounded-full
              text-label-l3
              font-medium
              bg-success-50
              text-success-800
              border
              border-success-600
            "
          >
            {samples.length} collected
          </span>
        </div>

        <div className="bg-white rounded-xl p-4 min-h-[80px]">
          {samples.length === 0 ? (
            <p className="text-sm text-gray-500">
              No samples added yet. Select a sample type and click
              &nbsp;&quot;Add&quot;&nbsp;to get started.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {samples.map((sample, index) => (
                <div
                  key={index}
                  className="
                    flex
                    items-center
                    gap-2
                    px-3
                    py-1.5
                    rounded-full
                    bg-danger-100
                    text-pneutral-900
                    text-p2
                    font-medium
                  "
                >
                  <span>{sample}</span>

                  <button
                    onClick={() => handleDeleteSample(index)}
                    className="
                      flex
                      items-center
                      justify-center
                    "
                  >
                    <IoClose size={20} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Footer Buttons */}
      {samples.length > 0 && (
        <div className="flex justify-end gap-3 pt-2">
          <button
            onClick={handleCancel}
            className="
              min-w-[110px]
              h-11
              rounded-full
              border-[1.5px]
              border-pneutral-900
              bg-white
              text-pneutral-900
              text-label-l3
              font-medium
            "
          >
            Cancel
          </button>

          <button
            onClick={handleVititSample}
            className="
              min-w-[110px]
              h-11
              rounded-full
              bg-pneutral-900
              text-pneutral-50
              text-label-l3
              font-medium
            "
          >
            Submit
          </button>
        </div>
      )}
    </div>
  );
};

export default SampleCollect;
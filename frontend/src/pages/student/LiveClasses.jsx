import React, { useEffect, useState } from "react";
import { getScheduledClasses } from "../../api/liveClass.api";
import { getScheduledAudioClasses } from "../../api/audioLiveClass.api";
import LiveClassesTable from "../../components/student/LiveClassesTable";
import { useAuthStore } from "../../store/useAuthStore";
import { useNavigate } from "react-router-dom";
import LiveAudioClassesTable from "../../components/student/LiveAudioClassesTable";

const StudentLiveClasses = () => {
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true); // new loading state
  const [loadingClasses,setLoadingClasses]=useState(false);
  const [Audioclasses,setAudioClasses]=useState([]);
  const { token } = useAuthStore();
  const navigate=useNavigate()
  useEffect(() => {
    const fetchClasses = async () => {
      try {
        setLoading(true);
        const res = await getScheduledClasses();
        setClasses(res.data.classes || []); // ensure it's an array
      } catch (error) {
        console.error("Error fetching classes:", error.response || error.message);
      } finally {
        setLoading(false);
      }
    };

    fetchClasses();
  }, [token]);

  // Fetching Audio Classes;
  useEffect(()=>{
    const fetcheAudioClasses=async()=>{
      setLoadingClasses(true);  
      try{
        const res = await getScheduledAudioClasses();
        setAudioClasses(res.data.classes || []);
          console.log(Audioclasses);
         }catch(e){
             console.error("Error fetching classes:", error.response || error.message);
         }
         finally{
               setLoadingClasses(false);
         } 
    }
    fetcheAudioClasses();
  },[token]);

  return (
    <div className="p-6 bg-gray-50 min-h-screen">
  <button
        className="bg-blue-600 p-1.5 rounded-sm cursor-pointer text-white mb-4"
        onClick={() => {
          navigate("/student");
        }}
      >
        Back
      </button>      <h1 className="text-2xl font-bold mb-6 text-gray-800">
        Student Live Classes
      </h1>
      <LiveClassesTable classes={classes} loading={loading} />
      <h1 className="p-3 m-3 text-lg bg-white">Audio + Slide Synchronization Live classes</h1>
      <LiveAudioClassesTable classes={Audioclasses} loadingClasses={loadingClasses}/>
    </div>
  );
};

export default StudentLiveClasses;